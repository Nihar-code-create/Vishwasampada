import { NativeModules, Platform } from 'react-native';
import { getInstalledApps } from './installedApps';

// Only exists on Android, and only in a build that ran through
// plugins/withStrictModeAccessibility (custom dev client / EAS build, not
// Expo Go) — the same Accessibility Service that powers Strict Mode also
// records per-app foreground time, which is what this reads.
const { StrictModeNative } = NativeModules;

const UNAVAILABLE_ERROR = new Error(
  'Screen time needs Accessibility access and a custom build — not available here.'
);

export function formatMinutes(minutes) {
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

// Today's usage broken down by app, matched up with each app's label/icon
// (usage itself only carries package names) and sorted busiest-first.
export async function getAppUsageToday() {
  if (Platform.OS !== 'android' || !StrictModeNative?.getAppUsageToday) {
    return { data: [], error: UNAVAILABLE_ERROR };
  }
  try {
    const raw = await StrictModeNative.getAppUsageToday();
    const usage = JSON.parse(raw);
    const { data: apps } = await getInstalledApps();
    const infoByPackage = {};
    apps.forEach((app) => {
      infoByPackage[app.packageName] = app;
    });
    const data = usage
      .filter((u) => u.minutes > 0)
      .map((u) => ({
        packageName: u.packageName,
        minutes: u.minutes,
        label: infoByPackage[u.packageName]?.label || u.packageName,
        icon: infoByPackage[u.packageName]?.icon || null,
      }))
      .sort((a, b) => b.minutes - a.minutes);
    return { data, error: null };
  } catch (error) {
    return { data: [], error };
  }
}

// Total screen time per day for the last 7 days (oldest first, today last).
export async function getWeeklyUsage() {
  if (Platform.OS !== 'android' || !StrictModeNative?.getWeeklyUsage) {
    return { data: [], error: UNAVAILABLE_ERROR };
  }
  try {
    const raw = await StrictModeNative.getWeeklyUsage();
    return { data: JSON.parse(raw), error: null };
  } catch (error) {
    return { data: [], error };
  }
}
