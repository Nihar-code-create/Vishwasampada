package __PACKAGE__

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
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
  //
  // A per-app time budget should only ever care about usage from the moment
  // it was set, not whatever was already clocked up earlier today — so
  // whenever an app is newly added, its limit is changed, or Focus Mode is
  // switched on, that app's limit-usage counter is wiped here, right before
  // the new config is stored. See StrictModeAccessibilityService.flushForegroundTime,
  // which is what actually accumulates it.
  @ReactMethod
  fun syncApps(enabled: Boolean, appsJson: String) {
    val prefs = usagePrefs()
    val wasEnabled = prefs.getBoolean(StrictModeAccessibilityService.KEY_ENABLED, false)
    val justTurnedOn = enabled && !wasEnabled

    val previousLimitByPackage = mutableMapOf<String, Int>()
    prefs.getString(StrictModeAccessibilityService.KEY_APPS, null)?.let { raw ->
      try {
        val arr = JSONArray(raw)
        for (i in 0 until arr.length()) {
          val entry = arr.getJSONObject(i)
          previousLimitByPackage[entry.optString("packageName")] = entry.optInt("dailyLimitMinutes", 0)
        }
      } catch (e: Exception) {
        // Ignore — treated the same as "no previous config", below.
      }
    }

    val editor = prefs.edit()
    try {
      val incoming = JSONArray(appsJson)
      for (i in 0 until incoming.length()) {
        val entry = incoming.getJSONObject(i)
        val pkg = entry.optString("packageName")
        val newLimit = entry.optInt("dailyLimitMinutes", 0)
        val oldLimit = previousLimitByPackage[pkg]
        if (justTurnedOn || oldLimit == null || oldLimit != newLimit) {
          editor.remove(StrictModeAccessibilityService.limitUsageKey(pkg))
        }
      }
    } catch (e: Exception) {
      // Ignore — the config write below still happens either way.
    }

    editor
      .putBoolean(StrictModeAccessibilityService.KEY_ENABLED, enabled)
      .putString(StrictModeAccessibilityService.KEY_APPS, appsJson)
      .apply()
  }

  private fun usagePrefs() =
    reactContext.getSharedPreferences(StrictModeAccessibilityService.PREFS_NAME, Context.MODE_PRIVATE)

  // Packages with a Launcher-visible activity — i.e. apps a person actually
  // opens, as opposed to background system/Android components (System UI,
  // Google Play services, carrier services, etc.) which also generate
  // window-state events the accessibility service sees and would otherwise
  // pollute the Screen Time weekly graph.
  private fun launchablePackages(): Set<String> {
    val intent = Intent(Intent.ACTION_MAIN).apply { addCategory(Intent.CATEGORY_LAUNCHER) }
    return reactContext.packageManager
      .queryIntentActivities(intent, PackageManager.MATCH_DEFAULT_ONLY)
      .map { it.activityInfo.packageName }
      .toSet()
  }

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
  // today last), for the Screen Time feature's optional weekly graph —
  // external apps only, so Android/system components don't inflate it.
  @ReactMethod
  fun getWeeklyUsage(promise: Promise) {
    try {
      val all = usagePrefs().all
      val externalPackages = launchablePackages()
      val dateFormat = SimpleDateFormat("yyyy-MM-dd", Locale.US)
      val result = JSONArray()
      for (offset in 6 downTo 0) {
        val cal = Calendar.getInstance()
        cal.add(Calendar.DAY_OF_YEAR, -offset)
        val prefix = StrictModeAccessibilityService.usageKeyPrefix(offset)
        var totalMs = 0L
        for ((key, value) in all) {
          if (key.startsWith(prefix) && value is Long && key.removePrefix(prefix) in externalPackages) {
            totalMs += value
          }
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
