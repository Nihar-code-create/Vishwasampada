package __PACKAGE__

import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import java.io.FileOutputStream
import org.json.JSONArray

/**
 * JS-facing bridge for the real, lock-screen-capable water-reminder alarm.
 * See WaterAlarmNotifier for what actually happens when one fires — the
 * notification it posts (with a working Stop action) IS the alarm; there is
 * no JS-side takeover UI anymore, so this module only ever needs to
 * schedule/cancel alarms (via WaterAlarmReceiver + AlarmManager) and record
 * which sound should play.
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
      WaterAlarmStore.saveSound(reactContext, persistSoundLocally(spec))
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("ERROR", e)
    }
  }

  // A picked sound arrives as a URI into somebody else's storage: an
  // expo-document-picker copy in the app's *cache* directory, which Android
  // may evict whenever it wants storage back, or a content:// URI whose read
  // grant doesn't outlive the process. Either way the alarm would quietly
  // revert to the system ringtone weeks later with nothing to show why.
  //
  // So take our own copy, once, into filesDir — which nothing but an
  // uninstall clears — and store a spec pointing at that instead.
  private fun persistSoundLocally(spec: String): String {
    if (!spec.startsWith("uri:")) return spec
    val dest = File(reactContext.filesDir, LOCAL_SOUND_FILE)
    val source = Uri.parse(spec.removePrefix("uri:"))
    // Already our own copy (every app launch re-syncs the saved spec).
    if (source.scheme == "file" && source.path == dest.absolutePath) return spec

    return try {
      reactContext.contentResolver.openInputStream(source).use { input ->
        requireNotNull(input) { "sound source could not be opened" }
        FileOutputStream(dest).use { output -> input.copyTo(output) }
      }
      "uri:" + Uri.fromFile(dest).toString()
    } catch (e: Exception) {
      // The source is already gone. If an earlier sync got a copy, keep
      // using it rather than replacing a working sound with a dead
      // reference; otherwise hand back the original and let
      // WaterAlarmNotifier fall through to the default ringtone.
      if (dest.exists()) "uri:" + Uri.fromFile(dest).toString() else spec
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

  // Android 14 (API 34) turned USE_FULL_SCREEN_INTENT into a special app
  // access. It is auto-granted only to apps whose *core* function is
  // alarms or calls - which Play decides from the declaration in Console,
  // and which this app (an education app with a water reminder as one
  // feature) does not qualify for. So on a fresh install here the grant is
  // absent, setFullScreenIntent() silently downgrades to an ordinary
  // heads-up notification, and the alarm quietly stops taking over the
  // lock screen with no error anywhere.
  //
  // Exposing the check lets JS ask before sending anyone to Settings,
  // rather than bouncing them there on every launch.
  @ReactMethod
  fun canUseFullScreenIntent(promise: Promise) {
    try {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
        // Below API 34 it is a normal install-time permission, always held.
        promise.resolve(true)
        return
      }
      val manager = reactContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      promise.resolve(manager.canUseFullScreenIntent())
    } catch (e: Exception) {
      promise.resolve(false)
    }
  }

  // There is no runtime dialog for this one, only a per-app system
  // settings screen. Resolves false rather than rejecting when the screen
  // cannot be opened (below API 34, or an OEM build that does not ship
  // it) so JS can treat it as "nothing to ask" instead of an error.
  @ReactMethod
  fun openFullScreenIntentSettings(promise: Promise) {
    try {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
        promise.resolve(false)
        return
      }
      val intent = Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT).apply {
        data = Uri.parse("package:" + reactContext.packageName)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      reactContext.startActivity(intent)
      promise.resolve(true)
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

  private companion object {
    const val LOCAL_SOUND_FILE = "water_alarm_sound"
  }

  // The water-reminder state is a plain JSON file on the device rather than
  // a database — see WaterAlarmStore for where it lives and why. JS reads
  // and writes it through here so there is exactly one copy: the same file
  // WaterAlarmBootReceiver re-arms from with no JS engine running.
  @ReactMethod
  fun readSettings(promise: Promise) {
    try {
      promise.resolve(WaterAlarmStore.readDocumentJson(reactContext))
    } catch (e: Exception) {
      promise.resolve(null)
    }
  }

  // Merges rather than overwrites: the schedule and sound keys belong to
  // native, and a JS settings object saved from a slightly stale read would
  // otherwise stamp yesterday's times back over them.
  @ReactMethod
  fun writeSettings(json: String, promise: Promise) {
    try {
      WaterAlarmStore.mergeDocument(reactContext, json)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("ERROR", e)
    }
  }

  // Lets the UI show people where their data actually is.
  @ReactMethod
  fun getStoragePath(promise: Promise) {
    try {
      promise.resolve(WaterAlarmStore.file(reactContext).absolutePath)
    } catch (e: Exception) {
      promise.resolve(null)
    }
  }

  private fun cancelPersisted() {
    for (entry in WaterAlarmStore.load(reactContext)) {
      WaterAlarmReceiver.cancel(reactContext, entry.id)
    }
    // A snooze is armed outside the stored slots, so it would otherwise
    // outlive the reminders it came from and ring after they were turned off.
    WaterAlarmReceiver.cancel(reactContext, WaterAlarmReceiver.SNOOZE_ID)
  }
}
