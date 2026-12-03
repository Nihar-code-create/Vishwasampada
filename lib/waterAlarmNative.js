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
