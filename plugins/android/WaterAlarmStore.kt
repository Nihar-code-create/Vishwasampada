package __PACKAGE__

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * The whole water-reminder state, as one plain JSON file on the device —
 * the phone itself is the database, there is no table and no server copy.
 *
 * It lives in the app's own folder on shared storage:
 *
 *   Internal storage/Android/data/<package>/files/vishwasampada/
 *     water-reminders.json
 *
 * which is browsable over USB and in most file managers, yet needs no
 * storage permission on any Android version. A top-level
 * /sdcard/vishwasampada would be more visible still, but from Android 11
 * writing there requires MANAGE_EXTERNAL_STORAGE — the same breed of
 * Play-restricted permission this app already gave up SCHEDULE_EXACT_ALARM
 * to avoid, and a far worse trade for a folder nobody opens twice.
 *
 * Native owns the file rather than JS because the parts that matter most
 * have to work with no JS engine alive at all: WaterAlarmBootReceiver
 * re-arms every alarm from it after a reboot (AlarmManager forgets
 * everything across one), and WaterAlarmReceiver checks it before
 * perpetuating a slot that has since been removed.
 */
object WaterAlarmStore {
  private const val FOLDER_NAME = "vishwasampada"
  private const val FILE_NAME = "water-reminders.json"

  // Native-owned keys. JS writes the rest of the document (wake/sleep
  // times, goal, sound choice) and is deliberately prevented from echoing
  // these two back — see mergeDocument.
  const val KEY_SCHEDULE = "schedule"
  const val KEY_SOUND = "soundSpec"

  // Where this state used to live. Read once and carried across, so
  // updating to a file-backed build doesn't silently lose a schedule.
  private const val LEGACY_PREFS = "water_alarm"
  private const val LEGACY_KEY_SCHEDULE = "schedule"
  private const val LEGACY_KEY_SOUND = "sound"

  data class Entry(val id: Int, val hour: Int, val minute: Int, val amountMl: Int)

  fun folder(context: Context): File {
    // getExternalFilesDir is null when external storage happens to be
    // unmounted; the private internal dir is always there.
    val base = context.getExternalFilesDir(null) ?: context.filesDir
    val dir = File(base, FOLDER_NAME)
    if (!dir.exists()) dir.mkdirs()
    return dir
  }

  fun file(context: Context): File = File(folder(context), FILE_NAME)

  @Synchronized
  fun readDocument(context: Context): JSONObject {
    val f = file(context)
    if (f.exists()) {
      try {
        return JSONObject(f.readText())
      } catch (e: Exception) {
        // Truncated or hand-edited into nonsense. Fall through and rebuild
        // from whatever the legacy store still has rather than throwing in
        // a BroadcastReceiver with no user present.
      }
    }
    return migrateFromPrefs(context)
  }

  @Synchronized
  fun writeDocument(context: Context, document: JSONObject) {
    try {
      document.put("updatedAt", System.currentTimeMillis())
      // Indented on purpose: the point of a file over a database is that
      // someone can open it and read it.
      file(context).writeText(document.toString(2))
    } catch (e: Exception) {
      // Storage full or unmounted. The in-memory alarms stay armed; the
      // next successful write catches the file up.
    }
  }

  /**
   * Folds a JS-written document into the file, preserving the two keys
   * native owns. Without that guard, JS saving a settings object it read a
   * moment earlier would stamp a stale schedule back over the fresh one
   * applySchedule had just written, and the boot receiver would re-arm
   * yesterday's times.
   */
  @Synchronized
  fun mergeDocument(context: Context, incomingJson: String) {
    val document = readDocument(context)
    val incoming = JSONObject(incomingJson)
    for (key in incoming.keys()) {
      if (key == KEY_SCHEDULE || key == KEY_SOUND) continue
      document.put(key, incoming.get(key))
    }
    writeDocument(context, document)
  }

  fun readDocumentJson(context: Context): String = readDocument(context).toString()

  private fun migrateFromPrefs(context: Context): JSONObject {
    val document = JSONObject()
    try {
      val prefs = context.getSharedPreferences(LEGACY_PREFS, Context.MODE_PRIVATE)
      val schedule = prefs.getString(LEGACY_KEY_SCHEDULE, null)
      val sound = prefs.getString(LEGACY_KEY_SOUND, null)
      if (schedule == null && sound == null) return document
      if (schedule != null) document.put(KEY_SCHEDULE, JSONArray(schedule))
      if (sound != null) document.put(KEY_SOUND, sound)
      writeDocument(context, document)
      prefs.edit().clear().apply()
    } catch (e: Exception) {
      // Nothing to carry across, or it was unreadable — a fresh document is
      // the correct answer either way.
    }
    return document
  }

  fun save(context: Context, scheduleJson: String) {
    val document = readDocument(context)
    document.put(KEY_SCHEDULE, JSONArray(scheduleJson))
    writeDocument(context, document)
  }

  fun saveSound(context: Context, soundSpec: String) {
    val document = readDocument(context)
    document.put(KEY_SOUND, soundSpec)
    writeDocument(context, document)
  }

  fun loadSound(context: Context): String? {
    val spec = readDocument(context).optString(KEY_SOUND, "")
    return if (spec.isEmpty()) null else spec
  }

  fun clear(context: Context) {
    val document = readDocument(context)
    document.remove(KEY_SCHEDULE)
    writeDocument(context, document)
  }

  fun load(context: Context): List<Entry> {
    val arr = readDocument(context).optJSONArray(KEY_SCHEDULE) ?: return emptyList()
    return try {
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
