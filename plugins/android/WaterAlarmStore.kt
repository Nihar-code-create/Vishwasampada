package __PACKAGE__

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * Persists the current water-reminder schedule (one {id, hour, minute,
 * amountMl} entry per reminder slot) to SharedPreferences, so it survives
 * independently of the JS engine — WaterAlarmBootReceiver reads it back to
 * re-arm every alarm after a device reboot (AlarmManager forgets everything
 * across a reboot), and WaterAlarmReceiver checks it before perpetuating a
 * slot that's since been removed (e.g. reminders turned off).
 */
object WaterAlarmStore {
  private const val PREFS_NAME = "water_alarm"
  private const val KEY_SCHEDULE = "schedule"
  // Either "res:<raw resource name>" for one of the app's bundled presets
  // (constants/alarmSounds.js's ids are already valid Android raw resource
  // names — see plugins/withWaterAlarm.js, which copies those same mp3s
  // into res/raw/ at prebuild time) or "uri:<content/file uri>" for a
  // sound the user picked from their own device.
  private const val KEY_SOUND = "sound"

  data class Entry(val id: Int, val hour: Int, val minute: Int, val amountMl: Int)

  fun save(context: Context, scheduleJson: String) {
    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .putString(KEY_SCHEDULE, scheduleJson)
      .apply()
  }

  fun saveSound(context: Context, soundSpec: String) {
    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .putString(KEY_SOUND, soundSpec)
      .apply()
  }

  fun loadSound(context: Context): String? =
    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).getString(KEY_SOUND, null)

  fun clear(context: Context) {
    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .remove(KEY_SCHEDULE)
      .apply()
  }

  fun load(context: Context): List<Entry> {
    val raw = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .getString(KEY_SCHEDULE, null) ?: return emptyList()
    return try {
      val arr = JSONArray(raw)
      (0 until arr.length()).map { i ->
        val obj: JSONObject = arr.getJSONObject(i)
        Entry(
          id = obj.getInt("id"),
          hour = obj.getInt("hour"),
          minute = obj.getInt("minute"),
          amountMl = obj.optInt("amountMl", 0)
        )
      }
    } catch (e: Exception) {
      emptyList()
    }
  }

  fun contains(context: Context, id: Int): Boolean = load(context).any { it.id == id }
}
