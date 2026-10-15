import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useAuth } from './AuthContext';
import {
  clearAllNotifications,
  deleteNotification,
  fetchNotifications,
  fetchSentNotifications,
  markNotificationRead,
  sendNotification,
  updateNotification,
} from '../lib/notifications';

const NotificationsContext = createContext(null);

// There's no push/realtime channel on the AWS backend (Supabase Realtime's
// replacement would be an AppSync/WebSocket API — not built yet), so new
// notifications are picked up by polling instead of an inserts subscription.
// Kept short so a notification sent to this user shows up close to instantly
// rather than making them wait out a long interval; also re-polled the
// instant the app comes back to the foreground.
const POLL_INTERVAL_MS = 5_000;

export function NotificationsProvider({ children }) {
  const { user, isAdmin } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [sentNotifications, setSentNotifications] = useState([]);

  const refresh = useCallback(async () => {
    if (!user) {
      setNotifications([]);
      return;
    }
    const { notifications: list } = await fetchNotifications(user.id);
    setNotifications(list);
  }, [user]);

  // Direct notifications this admin has sent to a specific user — a separate
  // fetch/list from the inbox above (see listSentNotifications on the API
  // side for why broadcasts are excluded from it).
  const refreshSent = useCallback(async () => {
    if (!user || !isAdmin) {
      setSentNotifications([]);
      return;
    }
    const { notifications: list } = await fetchSentNotifications();
    setSentNotifications(list);
  }, [user, isAdmin]);

  useEffect(() => {
    refresh();
    refreshSent();
  }, [refresh, refreshSent]);

  // Picks up sends/edits/deletes (by this user or an admin) on a timer,
  // since there's no realtime push channel — see POLL_INTERVAL_MS above.
  useEffect(() => {
    if (!user) return undefined;
    const interval = setInterval(() => {
      refresh();
      refreshSent();
    }, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [user, refresh, refreshSent]);

  // Also refresh right away whenever the app is brought back to the
  // foreground, so returning to the app doesn't wait out the poll interval.
  useEffect(() => {
    if (!user) return undefined;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        refresh();
        refreshSent();
      }
    });
    return () => subscription.remove();
  }, [user, refresh, refreshSent]);

  const markRead = useCallback(
    async (id) => {
      if (!user) return;
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
      await markNotificationRead(id, user.id);
    },
    [user]
  );

  const create = useCallback(
    async ({ recipientId, message }) => {
      if (!user) return { error: new Error('Not signed in') };
      const { error } = await sendNotification({ senderId: user.id, recipientId, message });
      if (!error) {
        refresh();
        refreshSent();
      }
      return { error };
    },
    [user, refresh, refreshSent]
  );

  const update = useCallback(
    async (id, message) => {
      const { error } = await updateNotification(id, { message });
      if (!error) {
        refresh();
        refreshSent();
      }
      return { error };
    },
    [refresh, refreshSent]
  );

  const remove = useCallback(
    async (id) => {
      const { error } = await deleteNotification(id);
      if (!error) {
        refresh();
        refreshSent();
      }
      return { error };
    },
    [refresh, refreshSent]
  );

  const clearAll = useCallback(async () => {
    const { error } = await clearAllNotifications();
    if (!error) {
      refresh();
      refreshSent();
    }
    return { error };
  }, [refresh, refreshSent]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <NotificationsContext.Provider
      value={{
        notifications,
        sentNotifications,
        unreadCount,
        refresh,
        refreshSent,
        markRead,
        create,
        update,
        remove,
        clearAll,
      }}
    >
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications() {
  return useContext(NotificationsContext);
}
