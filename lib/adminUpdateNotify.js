import { getNotificationPrefs } from './notificationSettings';

// Imported lazily — same reasoning as elsewhere: this native module only
// exists once the app has been rebuilt with it included.
async function loadNotifications() {
  try {
    return { Notifications: await import('expo-notifications'), error: null };
  } catch {
    return { Notifications: null, error: new Error('Notifications unavailable') };
  }
}

// Fires one local notification per newly-arrived admin notification, gated
// by Settings > Notifications' "updates" toggle. Only ever reaches new
// items the 5s poll in NotificationsContext just found — there's no
// server-push channel, so this can't fire while the app is fully closed.
export async function presentAdminUpdateNotifications(newItems) {
  if (!newItems?.length) return;
  const prefs = await getNotificationPrefs();
  if (!prefs.allEnabled || !prefs.updatesEnabled) return;

  const { Notifications, error } = await loadNotifications();
  if (error) return;

  for (const item of newItems) {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Vishwasampada',
        body: item.message,
        data: { type: 'admin-update', id: item.id },
      },
      trigger: null,
    }).catch(() => {});
  }
}
