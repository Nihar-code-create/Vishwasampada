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
export async function rearmQuoteNotification() {
  const { Notifications, error } = await loadNotifications();
  if (error) return;

  const prefs = await getNotificationPrefs();
  if (!prefs.allEnabled || !prefs.quoteEnabled) {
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
