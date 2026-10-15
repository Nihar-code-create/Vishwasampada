package __PACKAGE__

import android.accessibilityservice.AccessibilityService
import android.content.SharedPreferences
import android.view.accessibility.AccessibilityEvent
import java.util.Calendar
import org.json.JSONArray
import org.json.JSONObject

/**
 * Watches for foreground-app changes system-wide and enforces the Strict
 * Mode rules synced from JS (see StrictModeModule.syncApps) — kicking the
 * user back to the home screen the instant a "restricted" app opens, or
 * once a per-app daily time budget runs out. Runs independently of the
 * React Native JS engine, so it keeps working even when the app is closed.
 */
class StrictModeAccessibilityService : AccessibilityService() {

  private var lastPackage: String? = null
  private var lastForegroundStart: Long = 0L

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    if (event == null || event.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
    val pkg = event.packageName?.toString() ?: return

    flushForegroundTime()
    lastPackage = pkg
    lastForegroundStart = System.currentTimeMillis()

    if (pkg == packageName) return
    if (!prefs().getBoolean(KEY_ENABLED, false)) return

    val entry = findEntry(pkg) ?: return

    if (entry.optBoolean("restricted", false)) {
      performGlobalAction(GLOBAL_ACTION_HOME)
      return
    }

    val limitMinutes = entry.optInt("dailyLimitMinutes", 0)
    if (limitMinutes > 0 && usedMinutesToday(pkg) >= limitMinutes) {
      performGlobalAction(GLOBAL_ACTION_HOME)
    }
  }

  override fun onInterrupt() {}

  private fun prefs(): SharedPreferences = getSharedPreferences(PREFS_NAME, MODE_PRIVATE)

  private fun findEntry(pkg: String): JSONObject? {
    val raw = prefs().getString(KEY_APPS, null) ?: return null
    return try {
      val arr = JSONArray(raw)
      (0 until arr.length())
        .map { arr.getJSONObject(it) }
        .firstOrNull { it.optString("packageName") == pkg }
    } catch (e: Exception) {
      null
    }
  }

  private fun flushForegroundTime() {
    val prevPkg = lastPackage ?: return
    if (lastForegroundStart == 0L) return
    val elapsedMs = System.currentTimeMillis() - lastForegroundStart
    if (elapsedMs <= 0) return
    val key = usageKey(prevPkg)
    val prevMs = prefs().getLong(key, 0L)
    prefs().edit().putLong(key, prevMs + elapsedMs).apply()
  }

  private fun usedMinutesToday(pkg: String): Int {
    return (prefs().getLong(usageKey(pkg), 0L) / 60000L).toInt()
  }

  private fun usageKey(pkg: String): String = "${usageKeyPrefix(0)}$pkg"

  companion object {
    const val PREFS_NAME = "strict_mode"
    const val KEY_APPS = "apps"
    const val KEY_ENABLED = "enabled"

    // Foreground time per app is recorded under "usage_<year>_<dayOfYear>_<package>"
    // every time the foreground app changes (see flushForegroundTime above), so
    // this same key scheme is how StrictModeModule reads it back out for the
    // Screen Time feature — today's totals per app, and a rollup per day for
    // the weekly graph.
    fun dayKey(offsetDays: Int = 0): String {
      val cal = Calendar.getInstance()
      cal.add(Calendar.DAY_OF_YEAR, -offsetDays)
      return "${cal.get(Calendar.YEAR)}_${cal.get(Calendar.DAY_OF_YEAR)}"
    }

    fun usageKeyPrefix(offsetDays: Int = 0): String = "usage_${dayKey(offsetDays)}_"
  }
}
