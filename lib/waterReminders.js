import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ALARM_SOUNDS } from '../constants/alarmSounds';
import {
  cancelAllNativeAlarms,
  canUseFullScreenIntent,
  isNativeAlarmAvailable,
  openFullScreenIntentSettings,
  scheduleNativeDailyAlarms,
  setNativeAlarmSound,
  readNativeSettings,
  writeNativeSettings,
  getNativeStoragePath,
} from './waterAlarmNative';

const SETTINGS_KEY = 'water:settings';
// Android locks a channel's importance at creation time — recreating it
// with the same id never raises it, so bumping the id is the only way to
// guarantee MAX importance (heads-up banner + sound) for anyone who had
// this channel created at a lower importance by an earlier build.
const CHANNEL_ID = 'water-reminders-v2';

const MIN_REMINDERS = 4;
const MAX_REMINDERS = 20;
const SERVING_ML = 250; // standard glass, used to size the reminder count
const POST_WAKE_BUFFER_MIN = 15; // give a moment to actually get up
const PRE_SLEEP_BUFFER_MIN = 60; // no reminders in the last hour before bed
const MIN_GAP_MIN = 30; // closest two reminders are ever allowed to sit
const MINUTES_PER_DAY = 1440;

const DEFAULT_SETTINGS = {
  enabled: false,
  onboarded: false,
  wakeHour: 6,
  wakeMinute: 0,
  sleepHour: 22,
  sleepMinute: 0,
  goalLiters: 5,
  scheduledIds: [],
  // Whether the user has already been sent to Android 14's "full-screen
  // notifications" settings screen once (see requestFullScreenIntentAccess).
  // Asking is worth doing; asking on every wizard run is nagging.
  fullScreenPromptShown: false,
  alarmSoundId: ALARM_SOUNDS[0].id,
  customAlarmUri: null,
  customAlarmName: null,
  // Which path applySchedule actually used last time — lets
  // ensureScheduleMatchesCapability (below) notice when the native alarm
  // bridge becomes available after an app update and silently upgrade an
  // already-enabled schedule instead of leaving it stuck on the old
  // expo-notifications fallback until the user happens to retoggle it.
  schedulingMode: null,
};

// Pushes whichever sound the user last picked (their own device-uploaded
// file, or a built-in preset — the two are kept mutually exclusive by the
// picker UI, see AlarmSoundPicker.js) to the native alarm bridge, so
// WaterAlarmService plays the right one when it next rings. See
// setNativeAlarmSound's own comment for the "res:"/"uri:" spec format.
// No-op on a build/platform without the native bridge (iOS, or an older
// build) — there's nothing to push the sound to in that case; the plain
// expo-notifications fallback just uses the channel's default sound.
export async function syncAlarmSoundToNative(settings) {
  const spec = settings.customAlarmUri ? `uri:${settings.customAlarmUri}` : `res:${settings.alarmSoundId}`;
  await setNativeAlarmSound(spec);
}

// `schedule` and `soundSpec` live in the same file but belong to the native
// side (WaterAlarmStore writes them; the boot receiver reads them with no JS
// running). They're stripped on the way in and out so a stale copy can never
// ride along inside a JS settings object and overwrite the real one.
const NATIVE_OWNED_KEYS = ['schedule', 'soundSpec', 'updatedAt'];

function withoutNativeKeys(obj) {
  const copy = { ...obj };
  for (const key of NATIVE_OWNED_KEYS) delete copy[key];
  return copy;
}

// Settings are a plain JSON file on the device, not a database — see
// WaterAlarmStore (native) for the path and why it's there. AsyncStorage is
// kept only as the iOS/older-build fallback and as the thing we migrate
// *off* on the first read after updating.
export async function getSettings() {
  const fileJson = await readNativeSettings();
  if (fileJson) {
    try {
      const parsed = JSON.parse(fileJson);
      // A document holding only native keys means the file exists but this
      // user's settings were never written into it yet — fall through to the
      // legacy store so their wake/sleep/goal survive the move.
      if (parsed && parsed.onboarded !== undefined) {
        return { ...DEFAULT_SETTINGS, ...withoutNativeKeys(parsed) };
      }
    } catch {
      // Unreadable file; the legacy store or defaults are the better answer.
    }
  }

  const raw = await AsyncStorage.getItem(SETTINGS_KEY);
  if (!raw) return { ...DEFAULT_SETTINGS };
  const settings = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  // One-time migration into the file, so this branch stops running.
  await saveSettings(settings);
  return settings;
}

export async function saveSettings(settings) {
  const json = JSON.stringify(withoutNativeKeys(settings));
  const wroteToFile = await writeNativeSettings(json);
  if (!wroteToFile) {
    await AsyncStorage.setItem(SETTINGS_KEY, json);
  }
}

// Where the user's reminder data actually sits, for anywhere the UI wants to
// tell them. Null on a platform/build without the native file store.
export async function getSettingsFilePath() {
  return getNativeStoragePath();
}

// Spreads `numberOfReminders` evenly between wake+buffer and sleep-buffer,
// sized so goalLiters splits into standard ~250mL servings (clamped to a
// sane count either way) — see the plan doc for the hydration-guidance
// reasoning behind these constants. Handles an overnight-shift wake/sleep
// pair (e.g. wake 22:00, sleep 06:00) via modulo-1440 arithmetic.
export function computeSchedule({ wakeHour, wakeMinute, sleepHour, sleepMinute, goalLiters }) {
  const goalMl = goalLiters * 1000;

  const wakeMin = wakeHour * 60 + wakeMinute;
  let sleepMin = sleepHour * 60 + sleepMinute;
  if (sleepMin <= wakeMin) sleepMin += MINUTES_PER_DAY;

  const startMin = wakeMin + POST_WAKE_BUFFER_MIN;
  const endMin = sleepMin - PRE_SLEEP_BUFFER_MIN;
  const windowMin = Math.max(0, endMin - startMin);

  // The goal sets how many reminders we'd like; the waking window sets how
  // many actually fit. Without the second clamp a short window (wake 06:00,
  // sleep 07:00 leaves none at all after the buffers) divides by a zero
  // spread and stacks every reminder on the identical minute — up to 20
  // alarms firing at once. Thin them to one per MIN_GAP_MIN instead, and
  // size the servings to whatever count survives so the daily goal still
  // adds up.
  const numberOfReminders = Math.max(
    1,
    Math.min(
      MAX_REMINDERS,
      Math.max(MIN_REMINDERS, Math.round(goalMl / SERVING_ML)),
      Math.floor(windowMin / MIN_GAP_MIN) + 1
    )
  );
  const amountPerReminderMl = Math.round(goalMl / numberOfReminders);

  const times = [];
  for (let i = 0; i < numberOfReminders; i++) {
    const offset = numberOfReminders === 1 ? 0 : (windowMin * i) / (numberOfReminders - 1);
    const minuteOfDay = (Math.round((startMin + offset) / 5) * 5) % MINUTES_PER_DAY;
    times.push({
      hour: Math.floor(minuteOfDay / 60),
      minute: minuteOfDay % 60,
      amountMl: amountPerReminderMl,
    });
  }
  return times;
}

// Imported lazily, same reasoning as elsewhere in this codebase: these
// native modules only exist once the app has been rebuilt with them
// included, and a top-level import would crash older builds.
async function loadNotifications() {
  try {
    return { Notifications: await import('expo-notifications'), error: null };
  } catch {
    return {
      Notifications: null,
      error: new Error('Water reminders need an app update. Please try again after the app is updated.'),
    };
  }
}

export async function requestNotificationPermission() {
  const { Notifications, error } = await loadNotifications();
  if (error) return { granted: false, error };
  const { granted } = await Notifications.requestPermissionsAsync();
  return { granted, error: granted ? null : new Error('Notification permission is required for water reminders.') };
}

// Exact alarms were deliberately given up. Google Play restricts
// SCHEDULE_EXACT_ALARM to apps whose *core* function needs precise timing
// (alarm clocks, calendars); a water reminder is one feature of five on
// the More page of an education app, which is not a position worth
// defending to a reviewer. The permission is now in app.json's
// blockedPermissions, so canScheduleExactAlarms() is always false and
// WaterAlarmReceiver.scheduleNext() takes the setAndAllowWhileIdle path
// it already had as a fallback.
//
// What that costs is more than it first looked. The obvious part: a
// reminder fires inside Doze's batching window rather than on the exact
// minute, so it can land a few minutes late on an idle device. The part
// that was missed, and that stopped the alarm ringing at all: an exact
// alarm is also the only alarm-shaped exemption from Android 12's ban on
// starting a foreground service from the background, so giving up
// exactness also gave up WaterAlarmService. The native side now rings
// straight from the BroadcastReceiver when the service is refused — see
// WaterAlarmNotifier — which is why reminders work again without the
// permission.
//
// The old requestExactAlarmPermission() helper and the "Alarms &
// reminders" trip to system Settings are gone with it: sending a user to a
// settings screen that no longer lists this app would read as broken.

// Unlike exact alarms, this one is worth asking for.
//
// Android 14 made USE_FULL_SCREEN_INTENT a special app access, auto-
// granted only to apps whose core function is alarms or calls. This app
// does not qualify, so on a fresh install the grant is missing and
// setFullScreenIntent() in WaterAlarmService silently degrades to an
// ordinary heads-up notification - the alarm rings, but it no longer
// takes over the lock screen, which is the entire point of having built
// a real alarm rather than a notification.
//
// Nothing surfaced that before: there was no check and no way to ask. So
// unlike the exact-alarm permission (dropped outright, because inexact
// timing is an acceptable degradation), this is genuinely worth one trip
// to Settings. Returns whether that trip actually happened, so the caller
// can record that it has asked and not ask again.
export async function requestFullScreenIntentAccess() {
  if (Platform.OS !== 'android') return false;
  if (await canUseFullScreenIntent()) return false;
  return openFullScreenIntentSettings();
}

// Cancels whatever was scheduled before (so editing/re-enabling never
// leaves stale reminders alongside new ones), then schedules one
// daily-repeating reminder per computed time.
//
// On a build with the native alarm bridge (see lib/waterAlarmNative.js),
// reminders are scheduled as real AlarmManager alarms that can wake the
// device and ring over the lock screen/other apps — otherwise (iOS, or an
// older build without the native module) this falls back to a plain
// expo-notifications local notification, same as before.
export async function applySchedule(settings) {
  const { Notifications, error } = await loadNotifications();
  if (error) return { settings, error };

  for (const id of settings.scheduledIds || []) {
    await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
  }

  const times = computeSchedule(settings);

  if (isNativeAlarmAvailable) {
    await cancelAllNativeAlarms();
    await scheduleNativeDailyAlarms(
      times.map(({ hour, minute, amountMl }, id) => ({ id, hour, minute, amountMl }))
    );
    await syncAlarmSoundToNative(settings);
    const updated = { ...settings, scheduledIds: [], schedulingMode: 'native' };
    await saveSettings(updated);
    return { settings: updated, error: null };
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Water reminders',
      importance: Notifications.AndroidImportance.MAX,
    });
  }

  const scheduledIds = [];
  for (const { hour, minute, amountMl } of times) {
    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Time to drink water',
        body: `Have about ${amountMl} mL to stay on track for today.`,
        data: { type: 'water-reminder', amountMl },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour,
        minute,
        channelId: CHANNEL_ID,
      },
    });
    scheduledIds.push(id);
  }

  const updated = { ...settings, scheduledIds, schedulingMode: 'expo-notifications' };
  await saveSettings(updated);
  return { settings: updated, error: null };
}

// Called once on app start (see App.js) — if reminders are already enabled
// but were last scheduled before this build had the native alarm bridge
// (or the other way around, e.g. a build regression), silently re-applies
// the schedule through whichever path is actually available now. Without
// this, updating to a build that finally has the real lock-screen alarm
// never actually benefits an existing user — their old expo-notifications
// schedule just keeps running untouched until they happen to toggle the
// setting off and back on.
export async function ensureScheduleMatchesCapability() {
  const settings = await getSettings();
  if (!settings.enabled) return;
  const currentMode = isNativeAlarmAvailable ? 'native' : 'expo-notifications';
  if (settings.schedulingMode !== currentMode) {
    await applySchedule(settings);
    return;
  }
  // The schedule itself is already on the right path, but the alarm sound
  // preference lives separately in native SharedPreferences (see
  // WaterAlarmStore) — sync it unconditionally too, every launch, so
  // someone who already upgraded to the native schedule before per-sound
  // syncing existed doesn't keep ringing the system default forever.
  if (isNativeAlarmAvailable) {
    await syncAlarmSoundToNative(settings);
  }
}

// Cancels every scheduled reminder without discarding the saved wake/sleep/
// goal, so re-enabling later can reschedule from the same settings.
//
// `enabled: false` has to be persisted here, not just reflected in the
// caller's state: it used to live only in WaterReminderDialog's useState, so
// turning reminders off looked right until the modal closed and then came
// back on — the summary screen read `enabled: true` again on reopen, and
// ensureScheduleMatchesCapability would happily reschedule everything on the
// next launch that saw a different schedulingMode.
export async function cancelAll() {
  const settings = await getSettings();
  if (isNativeAlarmAvailable) {
    await cancelAllNativeAlarms();
  }
  const { Notifications } = await loadNotifications();
  if (Notifications) {
    for (const id of settings.scheduledIds || []) {
      await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
    }
  }
  const updated = { ...settings, enabled: false, scheduledIds: [] };
  await saveSettings(updated);
  return { settings: updated, error: null };
}
