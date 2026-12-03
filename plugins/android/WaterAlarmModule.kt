package __PACKAGE__

import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import org.json.JSONArray

/**
 * JS-facing bridge for the real, lock-screen-capable water-reminder alarm.
 * See WaterAlarmService for what actually happens when one fires — the
 * notification it posts (with a working Stop action) IS the alarm; there is
 * no JS-side takeover UI anymore, so this module only ever needs to
 * schedule/cancel alarms (via WaterAlarmReceiver + AlarmManager) and record
 * which sound the service should play.
 */
class WaterAlarmModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName() = "WaterAlarmNative"

  // schedule: JSON array of {id, hour, minute, amountMl}. Replaces whatever
  // was scheduled before (mirrors applySchedule's "cancel then reschedule"
  // behaviour on the expo-notifications side for iOS).
  @ReactMethod
  fun scheduleDailyAlarms(scheduleJson: String, promise: Promise) {
    try {
      cancelPersisted()
      WaterAlarmStore.save(reactContext, scheduleJson)
      val arr = JSONArray(scheduleJson)
      for (i in 0 until arr.length()) {
        val entry = arr.getJSONObject(i)
        WaterAlarmReceiver.scheduleNext(
          reactContext,
          entry.getInt("id"),
          entry.getInt("hour"),
          entry.getInt("minute"),
          entry.optInt("amountMl", 0)
        )
      }
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("ERROR", e)
    }
  }

  // `spec` is "res:<raw resource name>" for a bundled preset or
  // "uri:<content/file uri>" for a device file the user picked — see
  // WaterAlarmStore.saveSound. Takes effect on the next alarm that fires;
  // doesn't touch whatever's already ringing right now.
  @ReactMethod
  fun setAlarmSound(spec: String, promise: Promise) {
    try {
      WaterAlarmStore.saveSound(reactContext, spec)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("ERROR", e)
    }
  }

  // Lets JS ask before sending the user to the system "Alarms & reminders"
  // screen, instead of opening it unconditionally every time.
  @ReactMethod
  fun canScheduleExactAlarms(promise: Promise) {
    try {
      promise.resolve(WaterAlarmReceiver.canScheduleExact(reactContext))
    } catch (e: Exception) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun cancelAllAlarms(promise: Promise) {
    try {
      cancelPersisted()
      WaterAlarmStore.clear(reactContext)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("ERROR", e)
    }
  }

  private fun cancelPersisted() {
    for (entry in WaterAlarmStore.load(reactContext)) {
      WaterAlarmReceiver.cancel(reactContext, entry.id)
    }
  }
}
