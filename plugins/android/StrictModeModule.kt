package __PACKAGE__

import android.content.Context
import android.content.Intent
import android.provider.Settings
import android.text.TextUtils
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale
import org.json.JSONArray
import org.json.JSONObject

class StrictModeModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName() = "StrictModeNative"

  @ReactMethod
  fun openAccessibilitySettings() {
    val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    reactContext.startActivity(intent)
  }

  @ReactMethod
  fun isAccessibilityServiceEnabled(promise: Promise) {
    try {
      val expected = "${reactContext.packageName}/${StrictModeAccessibilityService::class.java.name}"
      val enabledServices = Settings.Secure.getString(
        reactContext.contentResolver,
        Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
      ) ?: ""
      val splitter = TextUtils.SimpleStringSplitter(':')
      splitter.setString(enabledServices)
      var found = false
      while (splitter.hasNext()) {
        if (splitter.next().equals(expected, ignoreCase = true)) {
          found = true
          break
        }
      }
      promise.resolve(found)
    } catch (e: Exception) {
      promise.reject("ERROR", e)
    }
  }

  // Persists the current Strict Mode config (master switch + per-app rules)
  // to SharedPreferences so StrictModeAccessibilityService can read it
  // without needing the JS engine running.
  @ReactMethod
  fun syncApps(enabled: Boolean, appsJson: String) {
    reactContext
      .getSharedPreferences(StrictModeAccessibilityService.PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .putBoolean(StrictModeAccessibilityService.KEY_ENABLED, enabled)
      .putString(StrictModeAccessibilityService.KEY_APPS, appsJson)
      .apply()
  }

  private fun usagePrefs() =
    reactContext.getSharedPreferences(StrictModeAccessibilityService.PREFS_NAME, Context.MODE_PRIVATE)

  // Per-app foreground time recorded for today, for the Screen Time feature's
  // "every app" breakdown — see StrictModeAccessibilityService.flushForegroundTime.
  @ReactMethod
  fun getAppUsageToday(promise: Promise) {
    try {
      val prefix = StrictModeAccessibilityService.usageKeyPrefix(0)
      val result = JSONArray()
      for ((key, value) in usagePrefs().all) {
        if (key.startsWith(prefix) && value is Long) {
          val entry = JSONObject()
          entry.put("packageName", key.removePrefix(prefix))
          entry.put("minutes", (value / 60000L).toInt())
          result.put(entry)
        }
      }
      promise.resolve(result.toString())
    } catch (e: Exception) {
      promise.reject("ERROR", e)
    }
  }

  // Total device screen time per day for the last 7 days (oldest first,
  // today last), for the Screen Time feature's optional weekly graph.
  @ReactMethod
  fun getWeeklyUsage(promise: Promise) {
    try {
      val all = usagePrefs().all
      val dateFormat = SimpleDateFormat("yyyy-MM-dd", Locale.US)
      val result = JSONArray()
      for (offset in 6 downTo 0) {
        val cal = Calendar.getInstance()
        cal.add(Calendar.DAY_OF_YEAR, -offset)
        val prefix = StrictModeAccessibilityService.usageKeyPrefix(offset)
        var totalMs = 0L
        for ((key, value) in all) {
          if (key.startsWith(prefix) && value is Long) totalMs += value
        }
        val entry = JSONObject()
        entry.put("date", dateFormat.format(cal.time))
        entry.put("minutes", (totalMs / 60000L).toInt())
        result.put(entry)
      }
      promise.resolve(result.toString())
    } catch (e: Exception) {
      promise.reject("ERROR", e)
    }
  }
}
