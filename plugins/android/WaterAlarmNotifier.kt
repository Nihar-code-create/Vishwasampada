package __PACKAGE__

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat

/**
 * Everything about *presenting* a water alarm, shared by the two paths that
 * can ring one.
 *
 * Why there are two paths at all: Android 12 forbids starting a foreground
 * service from the background, and the only alarm-shaped exemption is an
 * *exact* alarm. This app deliberately gave up SCHEDULE_EXACT_ALARM (Play
 * restricts it to apps whose core function is alarms/calendars), so every
 * reminder fires as an inexact alarm and WaterAlarmService.start() is
 * refused with ForegroundServiceStartNotAllowedException on essentially
 * every modern device. That refusal used to be swallowed, which is why the
 * alarm silently never rang.
 *
 * Posting a notification from a BroadcastReceiver, by contrast, is never
 * restricted. So the fallback path rings through the notification channel's
 * own sound instead of a service-owned MediaPlayer: it plays once rather
 * than looping, but it actually happens. The service path is kept for the
 * users who do qualify (battery optimisation turned off for this app),
 * where it still gives the full looping-until-stopped alarm.
 */
object WaterAlarmNotifier {
  // The service owns this one and cancels it in onDestroy.
  const val NOTIFICATION_ID = 7821

  // The no-service fallback owns this one. Deliberately a different id so
  // the service tearing itself down can never cancel a notification the
  // receiver just posted.
  const val FALLBACK_NOTIFICATION_ID = 7822

  const val ACTION_RING = "WATER_ALARM_RING"
  const val EXTRA_AMOUNT_ML = "amountMl"

  // Silent at the channel level: on the service path MediaPlayer is the one
  // audio source, and a channel sound would play on top of it. Suffixed
  // because a channel's importance and vibration are locked at creation
  // time - the same reasoning as CHANNEL_ID in lib/waterReminders.js.
  // Anyone who had the original soundless, vibrationless
  // "water-alarm-fullscreen" created by an earlier build needs a new id to
  // get vibration.
  private const val SILENT_CHANNEL_ID = "water-alarm-fullscreen-v2"
  private const val LEGACY_SILENT_CHANNEL_ID = "water-alarm-fullscreen"

  // One channel per distinct sound, because a channel's sound is also fixed
  // at creation. Switching sounds therefore means switching channels; the
  // stale ones are deleted so the app's notification settings don't fill up
  // with a row per sound the user ever tried.
  private const val SOUNDING_CHANNEL_PREFIX = "water-alarm-ring-"

  private val VIBRATION_PATTERN = longArrayOf(0, 700, 400, 700, 400, 700)

  private const val RING_TIMEOUT_MS = 3 * 60 * 1000L

  private fun manager(context: Context) =
    context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

  fun defaultRingtoneUri(context: Context): Uri? =
    RingtoneManager.getActualDefaultRingtoneUri(context, RingtoneManager.TYPE_ALARM)
      ?: RingtoneManager.getValidRingtoneUri(context)

  /**
   * Resolves whatever the user last picked in AlarmSoundPicker (see
   * WaterAlarmStore.loadSound) - a bundled preset ("res:<raw name>", copied
   * into res/raw/ at prebuild time by withWaterAlarm.js) or a file they
   * chose from their own device ("uri:<file uri>", copied into the app's own
   * storage by WaterAlarmModule.setAlarmSound so it can't rot). Falls back
   * to the system alarm ringtone if nothing was ever picked, or if the pick
   * no longer resolves.
   */
  fun selectedSoundUri(context: Context): Uri? {
    val spec = WaterAlarmStore.loadSound(context) ?: return defaultRingtoneUri(context)
    return when {
      spec.startsWith("res:") -> {
        val name = spec.removePrefix("res:")
        val resId = context.resources.getIdentifier(name, "raw", context.packageName)
        if (resId != 0) Uri.parse("android.resource://" + context.packageName + "/" + resId)
        else defaultRingtoneUri(context)
      }
      spec.startsWith("uri:") -> Uri.parse(spec.removePrefix("uri:"))
      else -> defaultRingtoneUri(context)
    }
  }

  private fun alarmAudioAttributes(): AudioAttributes =
    AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_ALARM)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build()

  fun silentChannelId(context: Context): String {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return SILENT_CHANNEL_ID
    val manager = manager(context)
    manager.deleteNotificationChannel(LEGACY_SILENT_CHANNEL_ID)
    if (manager.getNotificationChannel(SILENT_CHANNEL_ID) == null) {
      val channel = NotificationChannel(
        SILENT_CHANNEL_ID, "Water alarm", NotificationManager.IMPORTANCE_HIGH
      )
      channel.description = "Full-screen water reminder alarm"
      channel.setSound(null, null)
      // The service's MediaPlayer can still fail (no ringtone on the ROM, a
      // sound that won't decode). Vibration is what's left to get attention,
      // and a channel does not vibrate unless asked - the old code assumed
      // it did.
      channel.enableVibration(true)
      channel.vibrationPattern = VIBRATION_PATTERN
      manager.createNotificationChannel(channel)
    }
    return SILENT_CHANNEL_ID
  }

  /**
   * The channel used when there is no service to play audio - it carries the
   * selected sound itself, on the alarm stream.
   */
  fun soundingChannelId(context: Context): String {
    val spec = WaterAlarmStore.loadSound(context) ?: "default"
    val id = SOUNDING_CHANNEL_PREFIX + Integer.toHexString(spec.hashCode())
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return id

    val manager = manager(context)
    for (existing in manager.notificationChannels) {
      if (existing.id.startsWith(SOUNDING_CHANNEL_PREFIX) && existing.id != id) {
        manager.deleteNotificationChannel(existing.id)
      }
    }
    if (manager.getNotificationChannel(id) == null) {
      val channel = NotificationChannel(
        id, "Water alarm sound", NotificationManager.IMPORTANCE_HIGH
      )
      channel.description = "Plays your chosen water reminder alarm sound"
      channel.setSound(selectedSoundUri(context), alarmAudioAttributes())
      channel.enableVibration(true)
      channel.vibrationPattern = VIBRATION_PATTERN
      manager.createNotificationChannel(channel)
    }
    return id
  }

  fun build(context: Context, amountMl: Int, channelId: String, ongoing: Boolean): Notification {
    val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
      ?: Intent()
    launchIntent.flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or
      Intent.FLAG_ACTIVITY_SINGLE_TOP
    launchIntent.action = ACTION_RING
    launchIntent.putExtra(EXTRA_AMOUNT_ML, amountMl)
    val fullScreenPendingIntent = PendingIntent.getActivity(
      context, 0, launchIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val stopIntent = Intent(context, WaterAlarmReceiver::class.java).apply {
      action = WaterAlarmReceiver.ACTION_STOP
    }
    val stopPendingIntent = PendingIntent.getBroadcast(
      context, 1, stopIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    // Carries amountMl so the snoozed copy says the same thing when it
    // comes back; FLAG_UPDATE_CURRENT keeps that extra fresh across
    // reminders that share this request code.
    val snoozeIntent = Intent(context, WaterAlarmReceiver::class.java).apply {
      action = WaterAlarmReceiver.ACTION_SNOOZE
      putExtra(EXTRA_AMOUNT_ML, amountMl)
    }
    val snoozePendingIntent = PendingIntent.getBroadcast(
      context, 2, snoozeIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val builder = NotificationCompat.Builder(context, channelId)
      .setContentTitle("Time to drink water")
      .setContentText(
        if (amountMl > 0) "Have about " + amountMl + " mL to stay on track for today."
        else "Water reminder"
      )
      .setSmallIcon(android.R.drawable.ic_popup_reminder)
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setFullScreenIntent(fullScreenPendingIntent, true)
      .setContentIntent(fullScreenPendingIntent)
      .addAction(0, "Snooze " + WaterAlarmReceiver.SNOOZE_MINUTES + " min", snoozePendingIntent)
      .addAction(0, "Stop", stopPendingIntent)

    if (ongoing) {
      // The service is alive and looping audio: the alarm should stay put
      // until Stop, and the service's own timer takes it down.
      builder.setOngoing(true).setAutoCancel(false)
    } else {
      // Nothing is going to tear this one down, so it has to expire on its
      // own rather than sit there forever, and it stays dismissible.
      builder.setOngoing(false).setAutoCancel(true).setTimeoutAfter(RING_TIMEOUT_MS)
    }

    // Pre-O there is no channel to carry the sound, so the notification has
    // to carry it itself. Ignored on O+, where the channel wins.
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O && !ongoing) {
      builder.setSound(selectedSoundUri(context), AudioManager.STREAM_ALARM)
      builder.setVibrate(VIBRATION_PATTERN)
    }

    return builder.build()
  }

  /**
   * The path that actually runs on a normal device: ring straight from the
   * BroadcastReceiver, with no foreground service involved.
   */
  fun postSounding(context: Context, amountMl: Int) {
    try {
      val channelId = soundingChannelId(context)
      manager(context).notify(
        FALLBACK_NOTIFICATION_ID,
        build(context, amountMl, channelId, ongoing = false)
      )
    } catch (e: Exception) {
      // Notifications are off for the app, or the channel was blocked -
      // there is nothing further this can do, and throwing out of a receiver
      // with no user present would take the app down.
    }
  }

  fun cancel(context: Context) {
    val manager = manager(context)
    manager.cancel(NOTIFICATION_ID)
    manager.cancel(FALLBACK_NOTIFICATION_ID)
  }
}
