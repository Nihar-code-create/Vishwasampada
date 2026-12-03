package __PACKAGE__

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import androidx.core.app.NotificationCompat

/**
 * Owns the whole alarm, end to end — wakes the device, posts a full-screen-
 * intent notification (with a Stop action that goes straight to a
 * BroadcastReceiver, not through any Activity/JS) that shows over the lock
 * screen exactly like a real alarm clock app, and loops the user's selected
 * alarm sound (see startSound/WaterAlarmStore.loadSound). There is no JS
 * takeover anymore — this notification + service pairing IS the alarm,
 * start to stop, which is what makes Stop reliable even if the app/JS
 * engine is in no state to respond (killed, locked out, stuck).
 */
class WaterAlarmService : Service() {
  private var mediaPlayer: MediaPlayer? = null
  private var wakeLock: PowerManager.WakeLock? = null
  private val stopHandler = Handler(Looper.getMainLooper())
  private val stopRunnable = Runnable { stopSelf() }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val amountMl = intent?.getIntExtra(EXTRA_AMOUNT_ML, 0) ?: 0

    acquireWakeLock()
    startForeground(NOTIFICATION_ID, buildNotification(amountMl))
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
        // Already stopped — nothing to do.
      }
      it.release()
    }
    mediaPlayer = null
    wakeLock?.let { if (it.isHeld) it.release() }
    wakeLock = null
    (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(NOTIFICATION_ID)
    super.onDestroy()
  }

  private fun acquireWakeLock() {
    val powerManager = getSystemService(Context.POWER_SERVICE) as PowerManager
    wakeLock = powerManager.newWakeLock(
      PowerManager.PARTIAL_WAKE_LOCK or PowerManager.ACQUIRE_CAUSES_WAKEUP,
      "$packageName:WaterAlarm"
    )
    wakeLock?.acquire(MAX_RING_MS)
  }

  // Resolves whatever the user last picked in AlarmSoundPicker (see
  // WaterAlarmStore.loadSound) — a bundled preset ("res:<raw name>",
  // copied into res/raw/ at prebuild time by withWaterAlarm.js) or a file
  // they chose from their own device ("uri:<content/file uri>"). Falls
  // back to the system's default alarm ringtone if nothing was ever
  // selected, or if the selected one fails to load (e.g. a content:// URI
  // whose permission grant didn't survive — a stale pick, not a crash).
  private fun selectedSoundUri(): Uri? {
    val spec = WaterAlarmStore.loadSound(this) ?: return defaultRingtoneUri()
    return when {
      spec.startsWith("res:") -> {
        val name = spec.removePrefix("res:")
        val resId = resources.getIdentifier(name, "raw", packageName)
        if (resId != 0) Uri.parse("android.resource://$packageName/$resId") else defaultRingtoneUri()
      }
      spec.startsWith("uri:") -> Uri.parse(spec.removePrefix("uri:"))
      else -> defaultRingtoneUri()
    }
  }

  private fun defaultRingtoneUri(): Uri? =
    RingtoneManager.getActualDefaultRingtoneUri(this, RingtoneManager.TYPE_ALARM)
      ?: RingtoneManager.getValidRingtoneUri(this)

  private fun startSound() {
    val primaryUri = selectedSoundUri()
    if (!tryStartSound(primaryUri)) {
      // The selected sound itself failed to load (e.g. a revoked content://
      // grant) — one retry against the plain system ringtone rather than
      // ringing silently.
      val fallback = defaultRingtoneUri()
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
      // couldn't load — the full-screen notification + vibration (channel
      // default) still gets attention even with no audio.
      false
    }
  }

  private fun buildNotification(amountMl: Int): Notification {
    ensureChannel()

    val launchIntent = packageManager.getLaunchIntentForPackage(packageName) ?: Intent()
    launchIntent.flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or
      Intent.FLAG_ACTIVITY_SINGLE_TOP
    launchIntent.action = ACTION_RING
    launchIntent.putExtra(EXTRA_AMOUNT_ML, amountMl)
    val fullScreenPendingIntent = PendingIntent.getActivity(
      this, 0, launchIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val stopIntent = Intent(this, WaterAlarmReceiver::class.java).apply {
      action = WaterAlarmReceiver.ACTION_STOP
    }
    val stopPendingIntent = PendingIntent.getBroadcast(
      this, 1, stopIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    return NotificationCompat.Builder(this, CHANNEL_ID)
      .setContentTitle("Time to drink water")
      .setContentText(if (amountMl > 0) "Have about $amountMl mL to stay on track for today." else "Water reminder")
      .setSmallIcon(android.R.drawable.ic_popup_reminder)
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setOngoing(true)
      .setAutoCancel(false)
      .setFullScreenIntent(fullScreenPendingIntent, true)
      .setContentIntent(fullScreenPendingIntent)
      .addAction(0, "Stop", stopPendingIntent)
      .build()
  }

  private fun ensureChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (manager.getNotificationChannel(CHANNEL_ID) != null) return
    val channel = NotificationChannel(CHANNEL_ID, "Water alarm", NotificationManager.IMPORTANCE_HIGH)
    channel.description = "Full-screen water reminder alarm"
    // Silent at the channel level — MediaPlayer above is the single audio
    // source, so the channel doesn't also play its own sound on top of it.
    channel.setSound(null, null)
    manager.createNotificationChannel(channel)
  }

  companion object {
    private const val NOTIFICATION_ID = 7821
    private const val CHANNEL_ID = "water-alarm-fullscreen"
    private const val MAX_RING_MS = 3 * 60 * 1000L // safety stop if nothing ever dismisses it
    const val EXTRA_AMOUNT_ML = "amountMl"
    const val ACTION_RING = "WATER_ALARM_RING"

    // Android 12+ restricts starting a foreground service from the
    // background, and Android 14 throws if the declared service type isn't
    // allowed at that moment. An exact alarm normally earns the exemption,
    // but when the alarm had to fall back to an inexact one (no
    // "Alarms & reminders" access — see WaterAlarmReceiver.canScheduleExact)
    // the exemption doesn't apply, and an uncaught throw here crashes the
    // app from a BroadcastReceiver with no user present.
    fun start(context: Context, amountMl: Int) {
      val intent = Intent(context, WaterAlarmService::class.java)
      intent.putExtra(EXTRA_AMOUNT_ML, amountMl)
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          context.startForegroundService(intent)
        } else {
          context.startService(intent)
        }
      } catch (e: Exception) {
        // The reminder is lost for this occurrence; the receiver has
        // already re-armed tomorrow's before reaching here.
      }
    }

    fun stop(context: Context) {
      context.stopService(Intent(context, WaterAlarmService::class.java))
    }
  }
}
