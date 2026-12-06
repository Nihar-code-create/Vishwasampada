import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { quoteForDate } from '../constants/quotes';
import { getNotificationPrefs } from './notificationSettings';

const NOTIFICATION_ID_KEY = 'quote:notificationId';
const CHANNEL_ID = 'quote-of-day';
const HOUR = 18;
const MINUTE = 0;

// Imported lazily — same reasoning as lib/waterReminders.js: this native
// module only exists once the app has been rebuilt with it included.
async function loadNotifications() {
  try {
    return { Notifications: await import('expo-notifications'), error: null };
  } catch {
    return { Notifications: null, error: new Error('Notifications unavailable') };
  }
}

// The next 6pm — today if it hasn't passed yet, otherwise tomorrow.
export function nextSixPM(from = new Date()) {
  const next = new Date(from);
  next.setHours(HOUR, MINUTE, 0, 0);
  if (next <= from) next.setDate(next.getDate() + 1);
  return next;
}

// Android 13+ (API 33) will not display a notification unless the app
// holds POST_NOTIFICATIONS, and nothing on the quote path ever asked for
// it - the only requestPermissionsAsync() call in the whole codebase
// lives in lib/waterReminders.js. So for anyone who never switched water
// reminders on, scheduleNotificationAsync() below returned an id quite
// happily and the 6pm quote then silently never appeared.
//
// The prompt is deliberately NOT raised on the launch path. rearm() runs
// from QuoteNotificationArmer on every cold start, and firing a system
// permission dialog in the first second of a first launch - before the
// user has seen what the app even is - is both poor UX and the sort of
// thing a Play reviewer marks down. So launch only *checks*, and skips
// scheduling when the permission is absent; the request is raised from
// the Notifications settings dialog, where the user has just asked for
// quote notifications and the prompt has obvious context.
async function hasNotificationPermission(Notifications, requestPermission) {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  // canAskAgain false means the OS will not show the dialog again, so
  // requesting would be a silent no-op rather than a second chance.
  if (!requestPermission || !current.canAskAgain) return false;
  const next = await Notifications.requestPermissionsAsync();
  return !!next.granted;
}

async function cancelStored(Notifications) {
  const storedId = await AsyncStorage.getItem(NOTIFICATION_ID_KEY);
  if (storedId) {
    await Notifications.cancelScheduledNotificationAsync(storedId).catch(() => {});
    await AsyncStorage.removeItem(NOTIFICATION_ID_KEY);
  }
}

// Schedules a single one-shot notification for the next 6pm carrying that
// day's actual quote text (a native DAILY trigger can't vary its content
// per occurrence, so instead of repeating, this re-arms itself each time
// it's called — see components/QuoteNotificationArmer.js for when that is).
export async function rearmQuoteNotification({ requestPermission = false } = {}) {
  const { Notifications, error } = await loadNotifications();
  if (error) return;

  const prefs = await getNotificationPrefs();
  if (!prefs.allEnabled || !prefs.quoteEnabled) {
    await cancelStored(Notifications);
    return;
  }

  if (!(await hasNotificationPermission(Notifications, requestPermission))) {
    // Nothing would ever be displayed, so do not leave a stored schedule
    // id behind claiming otherwise. The next toggle in settings (which
    // does request) or a grant made in system Settings re-arms properly.
    await cancelStored(Notifications);
    return;
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Quote of the day',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }

  await cancelStored(Notifications);

  const target = nextSixPM();
  const quote = quoteForDate(target);
  const id = await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Quote of the day',
      body: `"${quote.text}" — ${quote.author}`,
      data: { type: 'quote-of-day' },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: target,
      channelId: CHANNEL_ID,
    },
  });
  await AsyncStorage.setItem(NOTIFICATION_ID_KEY, id);
}
