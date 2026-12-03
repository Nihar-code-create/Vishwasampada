package __PACKAGE__

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * AlarmManager alarms don't survive a reboot — this re-arms every
 * still-active water reminder (persisted by WaterAlarmModule.scheduleDailyAlarms)
 * the moment the device finishes booting, without needing the app/JS to
 * have run at all.
 */
class WaterAlarmBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Intent.ACTION_BOOT_COMPLETED) return
    // A boot receiver that throws takes the whole app down with it, and
    // there is no user present to see or act on it — so nothing in here is
    // allowed to escape, however the stored schedule turns out to look.
    try {
      for (entry in WaterAlarmStore.load(context)) {
        WaterAlarmReceiver.scheduleNext(context, entry.id, entry.hour, entry.minute, entry.amountMl)
      }
    } catch (e: Exception) {
      // Reminders resume the next time the app is opened and re-syncs.
    }
  }
}
