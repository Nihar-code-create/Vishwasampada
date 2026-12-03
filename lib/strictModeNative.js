import { NativeModules, Platform } from 'react-native';

// Only exists on Android, and only in a build that ran through
// plugins/withStrictModeAccessibility (custom dev client / EAS build, not
// Expo Go).
const { StrictModeNative } = NativeModules;

export function openAccessibilitySettings() {
  if (Platform.OS !== 'android' || !StrictModeNative) return;
  StrictModeNative.openAccessibilitySettings();
}

export async function isAccessibilityServiceEnabled() {
  if (Platform.OS !== 'android' || !StrictModeNative) return false;
  try {
    return await StrictModeNative.isAccessibilityServiceEnabled();
  } catch {
    return false;
  }
}

// Pushes the current Strict Mode config into native SharedPreferences so the
// always-running StrictModeAccessibilityService can enforce it without
// needing the JS engine alive.
export function syncBlockedApps(enabled, apps) {
  if (Platform.OS !== 'android' || !StrictModeNative) return;
  const payload = apps.map((app) => ({
    packageName: app.package_name,
    restricted: !!app.restricted,
    dailyLimitMinutes: app.daily_limit_minutes,
  }));
  StrictModeNative.syncApps(!!enabled, JSON.stringify(payload));
}
