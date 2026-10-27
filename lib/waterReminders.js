import { Linking, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ALARM_SOUNDS } from '../constants/alarmSounds';
import { fetchAlarmSounds } from './alarmSounds';

const SETTINGS_KEY = 'water:settings';
const CHANNEL_ID = 'water-reminders';

const MIN_REMINDERS = 4;
const MAX_REMINDERS = 20;
const SERVING_ML = 250; // standard glass, used to size the reminder count
const POST_WAKE_BUFFER_MIN = 15; // give a moment to actually get up
const PRE_SLEEP_BUFFER_MIN = 60; // no reminders in the last hour before bed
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
  alarmSoundId: ALARM_SOUNDS[0].id,
  customAlarmUri: null,
  customAlarmName: null,
  serverAlarmSoundId: null,
  serverAlarmSoundLabel: null,
  exactAlarmPromptShown: false,
};

// Whatever the user last picked, in this precedence order: their own
// device-uploaded file, then a mod-uploaded shared ringtone, then a
// built-in preset — the three are kept mutually exclusive by the picker
// UI (see AlarmSoundPicker.js), same "only one active source" pattern as
// pfp_key/pfp_number. A server sound's URL is a signed S3 link that
// expires, so it's re-fetched fresh here rather than ever being cached in
// settings — this is async for that reason (the other two paths resolve
// synchronously but are still returned through a Promise for one uniform
// call shape).
export async function resolveAlarmSoundUri(settings) {
  if (settings.customAlarmUri) return settings.customAlarmUri;

  if (settings.serverAlarmSoundId) {
    const { sounds } = await fetchAlarmSounds();
    const match = sounds.find((s) => s.id === settings.serverAlarmSoundId);
    if (match) return match.url;
    // Falls through to the built-in preset below if it was deleted.
  }

  const preset = ALARM_SOUNDS.find((s) => s.id === settings.alarmSoundId) ?? ALARM_SOUNDS[0];
  return preset.url;
}

export async function getSettings() {
  const raw = await AsyncStorage.getItem(SETTINGS_KEY);
  if (!raw) return { ...DEFAULT_SETTINGS };
  return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
}

export async function saveSettings(settings) {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

// Spreads `numberOfReminders` evenly between wake+buffer and sleep-buffer,
// sized so goalLiters splits into standard ~250mL servings (clamped to a
// sane count either way) — see the plan doc for the hydration-guidance
// reasoning behind these constants. Handles an overnight-shift wake/sleep
// pair (e.g. wake 22:00, sleep 06:00) via modulo-1440 arithmetic.
export function computeSchedule({ wakeHour, wakeMinute, sleepHour, sleepMinute, goalLiters }) {
  const goalMl = goalLiters * 1000;
  const numberOfReminders = Math.min(
    MAX_REMINDERS,
    Math.max(MIN_REMINDERS, Math.round(goalMl / SERVING_ML))
  );
  const amountPerReminderMl = Math.round(goalMl / numberOfReminders);

  const wakeMin = wakeHour * 60 + wakeMinute;
  let sleepMin = sleepHour * 60 + sleepMinute;
  if (sleepMin <= wakeMin) sleepMin += MINUTES_PER_DAY;

  const startMin = wakeMin + POST_WAKE_BUFFER_MIN;
  const endMin = sleepMin - PRE_SLEEP_BUFFER_MIN;
  const windowMin = Math.max(0, endMin - startMin);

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

// Android 12+ (API 31) only lets an app fire alarms at the exact minute if
// the user has separately granted "Alarms & reminders" special access —
// there's no in-app runtime dialog for it, only a system settings screen,
// and no way to read the current grant state from JS without a native
// module. So this just opens that screen once; if the user already granted
// it (or declines), nothing breaks — scheduling silently falls back to
// Android's nearest-while-idle alarm instead of firing at the exact
// minute. Settings page changes here only apply once the app is rebuilt
// with the SCHEDULE_EXACT_ALARM permission declared (see app.json).
export async function requestExactAlarmPermission() {
  if (Platform.OS !== 'android' || (Platform.Version ?? 0) < 31) return;
  try {
    await Linking.sendIntent('android.settings.REQUEST_SCHEDULE_EXACT_ALARM');
  } catch {
    // Some OEM builds don't ship this settings screen — reminders still
    // work, just on the inexact schedule.
  }
}

// Cancels whatever was scheduled before (so editing/re-enabling never
// leaves stale reminders alongside new ones), then schedules one
// daily-repeating notification per computed time.
export async function applySchedule(settings) {
  const { Notifications, error } = await loadNotifications();
  if (error) return { settings, error };

  for (const id of settings.scheduledIds || []) {
    await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Water reminders',
      importance: Notifications.AndroidImportance.MAX,
    });
  }

  const scheduledIds = [];
  for (const { hour, minute, amountMl } of computeSchedule(settings)) {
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

  const updated = { ...settings, scheduledIds };
  await saveSettings(updated);
  return { settings: updated, error: null };
}

// Cancels every scheduled reminder without discarding the saved wake/sleep/
// goal, so re-enabling later can reschedule from the same settings.
export async function cancelAll() {
  const settings = await getSettings();
  const { Notifications } = await loadNotifications();
  if (Notifications) {
    for (const id of settings.scheduledIds || []) {
      await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
    }
  }
  const updated = { ...settings, scheduledIds: [] };
  await saveSettings(updated);
  return { settings: updated, error: null };
}
