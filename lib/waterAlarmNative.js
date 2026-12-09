import { NativeModules, Platform } from 'react-native';

// Only exists on Android, and only in a build that ran through
// plugins/withWaterAlarm (custom dev client / EAS build, not Expo Go) —
// gives water reminders a real, lock-screen-capable alarm instead of a
// plain notification that only shows up while the app happens to be open.
// See WaterAlarmService (native) for what actually rings — the native
// notification's own Stop action is the only way to stop it, by design:
// it goes straight to a BroadcastReceiver, not through any Activity/JS, so
// it stays reliable even if the app/JS engine is in no state to respond.
// iOS has no equivalent capability available to a third-party app without
// a special Apple entitlement, so it stays on the plain expo-notifications
// path.
const { WaterAlarmNative } = NativeModules;

export const isNativeAlarmAvailable = Platform.OS === 'android' && !!WaterAlarmNative;

// `schedule` is [{ id, hour, minute, amountMl }, ...] — replaces whatever
// was scheduled before, same as the expo-notifications path does.
export async function scheduleNativeDailyAlarms(schedule) {
  if (!isNativeAlarmAvailable) return;
  await WaterAlarmNative.scheduleDailyAlarms(JSON.stringify(schedule));
}

// Whether the OS will currently honour an exact alarm. False is the normal
// state on a fresh install from Android 13 on — the native side degrades to
// an inexact alarm rather than failing (see WaterAlarmReceiver.scheduleNext),
// so this is only used to decide whether asking the user is worth it.
export async function canScheduleExactAlarms() {
  if (!isNativeAlarmAvailable || !WaterAlarmNative.canScheduleExactAlarms) return false;
  try {
    return await WaterAlarmNative.canScheduleExactAlarms();
  } catch {
    return false;
  }
}

// Whether the OS will let the alarm's notification take over the screen.
// On Android 14+ this is a special app access that Play only auto-grants
// to apps whose core function is alarms or calls - which this app is not
// - so False is the normal state on a fresh install there. When it is
// false the alarm still rings (the foreground service and its sound are
// unaffected); it just arrives as a heads-up notification instead of
// taking over the lock screen.
export async function canUseFullScreenIntent() {
  if (!isNativeAlarmAvailable || !WaterAlarmNative.canUseFullScreenIntent) return false;
  try {
    return await WaterAlarmNative.canUseFullScreenIntent();
  } catch {
    return false;
  }
}

// Opens the per-app system settings screen for that access. Resolves
// false when there is nothing to open (below Android 14, or an OEM build
// without the screen), so callers can skip the explanation rather than
// promising a screen that never appears.
export async function openFullScreenIntentSettings() {
  if (!isNativeAlarmAvailable || !WaterAlarmNative.openFullScreenIntentSettings) return false;
  try {
    return await WaterAlarmNative.openFullScreenIntentSettings();
  } catch {
    return false;
  }
}

export async function cancelAllNativeAlarms() {
  if (!isNativeAlarmAvailable) return;
  await WaterAlarmNative.cancelAllAlarms();
}

// Tells the native alarm which sound to loop next time it rings — `spec`
// is "res:<raw resource name>" for one of the bundled presets (see
// constants/alarmSounds.js; withWaterAlarm.js copies those same mp3s into
// res/raw/ at prebuild time under matching names) or "uri:<content/file
// uri>" for a file the user picked from their own device.
export async function setNativeAlarmSound(spec) {
  if (!isNativeAlarmAvailable) return;
  await WaterAlarmNative.setAlarmSound(spec);
}

// The reminder settings live in a plain JSON file on the device — see
// WaterAlarmStore (native) for the path and the reasoning. These three go
// through the bridge rather than reading the file from JS so that there is
// one writer and one copy: the same file the boot receiver re-arms from
// when no JS engine is running at all.
//
// All three resolve null/false rather than throwing on a build or platform
// without the bridge (iOS, older builds), so lib/waterReminders.js can fall
// back to AsyncStorage without special-casing the platform.
export async function readNativeSettings() {
  if (!isNativeAlarmAvailable || !WaterAlarmNative.readSettings) return null;
  try {
    return await WaterAlarmNative.readSettings();
  } catch {
    return null;
  }
}

export async function writeNativeSettings(json) {
  if (!isNativeAlarmAvailable || !WaterAlarmNative.writeSettings) return false;
  try {
    await WaterAlarmNative.writeSettings(json);
    return true;
  } catch {
    return false;
  }
}

export async function getNativeStoragePath() {
  if (!isNativeAlarmAvailable || !WaterAlarmNative.getStoragePath) return null;
  try {
    return await WaterAlarmNative.getStoragePath();
  } catch {
    return null;
  }
}
