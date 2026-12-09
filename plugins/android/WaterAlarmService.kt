package __PACKAGE__

import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.app.Service

/**
 * The *upgraded* half of the alarm: when the OS actually lets this service
 * start, it wakes the device and loops the user's chosen sound until Stop,
 * like a real alarm clock.
 *
 * It is no longer the only half. Android 12 refuses to start a foreground
 * service from the background unless the alarm that triggered it was an
 * exact one, and this app does not hold the exact-alarm permission (see
 * WaterAlarmReceiver.canScheduleExact). So on most devices start() below
 * returns false and WaterAlarmReceiver falls back to
 * WaterAlarmNotifier.postSounding, which rings via the notification channel
 * without needing a service at all. See WaterAlarmNotifier's header for the
 * full reasoning.
 *
 * The notification itself (and its Stop action, which goes straight to a
 * BroadcastReceiver rather than through any Activity/JS) is built by
 * WaterAlarmNotifier so both halves present an identical alarm.
 */
class WaterAlarmService : Service() {
  private var mediaPlayer: MediaPlayer? = null
  private var wakeLock: PowerManager.WakeLock? = null
  private val stopHandler = Handler(Looper.getMainLooper())
  private val stopRunnable = Runnable { stopSelf() }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val amountMl = intent?.getIntExtra(WaterAlarmNotifier.EXTRA_AMOUNT_ML, 0) ?: 0

    // Promote first, and within the few seconds the platform allows. Some
    // OEM builds (and some Android 12+ paths) accept startForegroundService
    // and only refuse here, so this has to be able to fail without losing
    // the reminder.
    try {
      startForeground(
        WaterAlarmNotifier.NOTIFICATION_ID,
        WaterAlarmNotifier.build(
          this,
          amountMl,
          WaterAlarmNotifier.silentChannelId(this),
          ongoing = true
        )
      )
    } catch (e: Exception) {
      WaterAlarmNotifier.postSounding(this, amountMl)
      stopSelf()
      return START_NOT_STICKY
    }

    acquireWakeLock()
    startSound()

    stopHandler.removeCallbacks(stopRunnable)
    stopHandler.postDelayed(stopRunnable, MAX_RING_MS)

    return START_REDELIVER_INTENT
  }

  override fun onDestroy() {
    stopHandler.removeCallbacks(stopRunnable)
    mediaPlayer?.let {
      try {
        it.stop()
      } catch (e: Exception) {
        // Already stopped - nothing to do.
      }
      it.release()
    }
    mediaPlayer = null
    releaseWakeLock()
    // Only this service's own notification. The fallback notification has a
    // separate id precisely so a dying service can't take it down.
    (getSystemService(Context.NOTIFICATION_SERVICE) as android.app.NotificationManager)
      .cancel(WaterAlarmNotifier.NOTIFICATION_ID)
    super.onDestroy()
  }

  private fun acquireWakeLock() {
    // A second alarm arriving while one is ringing used to overwrite this
    // field and orphan the previous lock until its own timeout expired.
    releaseWakeLock()
    val powerManager = getSystemService(Context.POWER_SERVICE) as PowerManager
    wakeLock = powerManager.newWakeLock(
      PowerManager.PARTIAL_WAKE_LOCK or PowerManager.ACQUIRE_CAUSES_WAKEUP,
      "$packageName:WaterAlarm"
    )
    wakeLock?.acquire(MAX_RING_MS)
  }

  private fun releaseWakeLock() {
    wakeLock?.let { if (it.isHeld) it.release() }
    wakeLock = null
  }

  private fun startSound() {
    val primaryUri = WaterAlarmNotifier.selectedSoundUri(this)
    if (!tryStartSound(primaryUri)) {
      // The selected sound itself failed to load (e.g. a file that went
      // missing) - one retry against the plain system ringtone rather than
      // ringing silently.
      val fallback = WaterAlarmNotifier.defaultRingtoneUri(this)
      if (fallback != primaryUri) tryStartSound(fallback)
    }
  }

  private fun tryStartSound(uri: Uri?): Boolean {
    if (uri == null) return false
    return try {
      mediaPlayer?.release()
      mediaPlayer = MediaPlayer().apply {
        setAudioAttributes(
          AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()
        )
        setDataSource(this@WaterAlarmService, uri)
        isLooping = true
        prepare()
        start()
      }
      true
    } catch (e: Exception) {
      // No ringtone available on this device/ROM, or the selected sound
      // couldn't load - the notification and its vibration (now actually
      // enabled on the channel) still get attention with no audio.
      false
    }
  }

  companion object {
    private const val MAX_RING_MS = 3 * 60 * 1000L // safety stop if nothing ever dismisses it

    /**
     * Returns whether the service was accepted. False is the ordinary
     * result on Android 12+ without exact-alarm access or a battery
     * optimisation exemption: the caller is expected to ring via
     * WaterAlarmNotifier.postSounding instead, rather than losing the
     * reminder the way swallowing this used to.
     */
    fun start(context: Context, amountMl: Int): Boolean {
      val intent = Intent(context, WaterAlarmService::class.java)
      intent.putExtra(WaterAlarmNotifier.EXTRA_AMOUNT_ML, amountMl)
      return try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          context.startForegroundService(intent)
        } else {
          context.startService(intent)
        }
        true
      } catch (e: Exception) {
        false
      }
    }

    fun stop(context: Context) {
      context.stopService(Intent(context, WaterAlarmService::class.java))
    }
  }
}
