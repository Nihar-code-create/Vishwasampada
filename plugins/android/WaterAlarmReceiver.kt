package __PACKAGE__

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import java.util.Calendar

/**
 * Fired by AlarmManager (see WaterAlarmModule.scheduleDailyAlarms) at a
 * water-reminder's scheduled time, even if the app process is completely
 * dead. Rings, then immediately re-arms itself for the same time tomorrow —
 * AlarmManager alarms are one-shot, so a "daily" reminder is really just
 * this receiver continually rescheduling its own next occurrence.
 *
 * Also handles the notification's two buttons, Snooze and Stop. Both arrive
 * here as broadcasts rather than going through an Activity or JS, which is
 * what makes them work no matter what state the app is in — killed, locked
 * out, or never opened since boot.
 */
class WaterAlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      ACTION_STOP -> {
        WaterAlarmService.stop(context)
        // The service cancels its own notification on the way down, but on
        // the no-service path there is nobody else to clear it.
        WaterAlarmNotifier.cancel(context)
        // Stop means "not again until tomorrow", so any snooze still
        // pending from an earlier tap on this same alarm goes with it.
        cancel(context, SNOOZE_ID)
        return
      }
      ACTION_SNOOZE -> {
        WaterAlarmService.stop(context)
        WaterAlarmNotifier.cancel(context)
        scheduleSnooze(context, intent.getIntExtra(EXTRA_AMOUNT_ML, 0))
        return
      }
    }

    val id = intent.getIntExtra(EXTRA_ID, -1)
    val hour = intent.getIntExtra(EXTRA_HOUR, -1)
    val minute = intent.getIntExtra(EXTRA_MINUTE, -1)
    val amountMl = intent.getIntExtra(EXTRA_AMOUNT_ML, 0)
    if (id < 0 || hour < 0 || minute < 0) return

    // Re-arm first, so tomorrow's reminder survives anything that goes
    // wrong while ringing today's. A snooze fires under SNOOZE_ID, which is
    // deliberately not a stored slot, so it rings once and stops there.
    if (WaterAlarmStore.contains(context, id)) {
      scheduleNext(context, id, hour, minute, amountMl)
    }

    // Android 12+ refuses a background foreground-service start unless the
    // alarm was an exact one, which this app's alarms are not. When that
    // refusal happens - the normal case - ring straight from here instead,
    // which is never restricted. See WaterAlarmNotifier for the full story.
    if (!WaterAlarmService.start(context, amountMl)) {
      WaterAlarmNotifier.postSounding(context, amountMl)
    }
  }

  companion object {
    const val ACTION_FIRE = "WATER_ALARM_FIRE"
    const val ACTION_STOP = "WATER_ALARM_STOP"
    const val ACTION_SNOOZE = "WATER_ALARM_SNOOZE"
    const val EXTRA_ID = "id"
    const val EXTRA_HOUR = "hour"
    const val EXTRA_MINUTE = "minute"
    const val EXTRA_AMOUNT_ML = "amountMl"

    const val SNOOZE_MINUTES = 5

    // Daily slots are indexed 0..19 (one per reminder, see computeSchedule).
    // A snooze deliberately sits outside that range so WaterAlarmStore
    // .contains() returns false for it and it never becomes a daily alarm.
    const val SNOOZE_ID = 9100

    fun nextTriggerMillis(hour: Int, minute: Int): Long {
      val cal = Calendar.getInstance()
      cal.set(Calendar.HOUR_OF_DAY, hour)
      cal.set(Calendar.MINUTE, minute)
      cal.set(Calendar.SECOND, 0)
      cal.set(Calendar.MILLISECOND, 0)
      if (cal.timeInMillis <= System.currentTimeMillis()) {
        cal.add(Calendar.DAY_OF_YEAR, 1)
      }
      return cal.timeInMillis
    }

    fun firePendingIntent(context: Context, id: Int, hour: Int, minute: Int, amountMl: Int): PendingIntent {
      val intent = Intent(context, WaterAlarmReceiver::class.java).apply {
        action = ACTION_FIRE
        putExtra(EXTRA_ID, id)
        putExtra(EXTRA_HOUR, hour)
        putExtra(EXTRA_MINUTE, minute)
        putExtra(EXTRA_AMOUNT_ML, amountMl)
      }
      return PendingIntent.getBroadcast(
        context, id, intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
    }

    // AlarmManager.setAlarmClock needs a "show" intent — tapping the alarm
    // icon in the status bar opens the app, same as any real alarm clock.
    fun showPendingIntent(context: Context): PendingIntent {
      val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
        ?: Intent()
      launchIntent.flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
      return PendingIntent.getActivity(
        context, 0, launchIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
    }

    // Android 12+ gates setAlarmClock/setExact* behind the user-granted
    // "Alarms & reminders" special access. Since SCHEDULE_EXACT_ALARM was
    // dropped from app.json (Play restricts it to apps whose core
    // function is alarms/calendars, which a water reminder inside an
    // education app is not), the app no longer holds that permission at
    // all — so on API 31+ this is now always false, and the inexact
    // branch in setAlarm below is the only one that ever runs.
    //
    // The exact branch is kept, guarded, rather than deleted: it costs
    // nothing and is what would take effect again if the permission were
    // ever reinstated. Calling setAlarmClock without the grant throws
    // SecurityException, which in a BroadcastReceiver (including
    // WaterAlarmBootReceiver, on every boot) would crash the app.
    fun canScheduleExact(context: Context): Boolean {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true
      val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
      return alarmManager.canScheduleExactAlarms()
    }

    private fun setAlarm(context: Context, triggerAt: Long, operation: PendingIntent) {
      val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager

      // Without exact-alarm access, degrade to an inexact wake-up instead
      // of not scheduling at all: the reminder still fires, just within
      // Doze's batching window rather than on the exact minute.
      if (!canScheduleExact(context)) {
        alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, operation)
        return
      }

      // Still guarded: the grant can be revoked between the check above and
      // this call, and some OEM builds throw here regardless.
      try {
        alarmManager.setAlarmClock(
          AlarmManager.AlarmClockInfo(triggerAt, showPendingIntent(context)),
          operation
        )
      } catch (e: SecurityException) {
        alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, operation)
      }
    }

    fun scheduleNext(context: Context, id: Int, hour: Int, minute: Int, amountMl: Int) {
      setAlarm(
        context,
        nextTriggerMillis(hour, minute),
        firePendingIntent(context, id, hour, minute, amountMl)
      )
    }

    fun scheduleSnooze(context: Context, amountMl: Int) {
      val triggerAt = System.currentTimeMillis() + SNOOZE_MINUTES * 60_000L
      val cal = Calendar.getInstance().apply { timeInMillis = triggerAt }
      setAlarm(
        context,
        triggerAt,
        firePendingIntent(
          context,
          SNOOZE_ID,
          cal.get(Calendar.HOUR_OF_DAY),
          cal.get(Calendar.MINUTE),
          amountMl
        )
      )
    }

    fun cancel(context: Context, id: Int) {
      val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
      alarmManager.cancel(firePendingIntent(context, id, 0, 0, 0))
    }
  }
}
