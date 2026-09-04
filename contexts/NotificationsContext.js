import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import {
  clearAllNotifications,
  deleteNotification,
  fetchNotifications,
  markNotificationRead,
  sendNotification,
  updateNotification,
} from '../lib/notifications';
import { supabase } from '../lib/supabase';

const NotificationsContext = createContext(null);

export function NotificationsProvider({ children }) {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState([]);

  const refresh = useCallback(async () => {
    if (!user) {
      setNotifications([]);
      return;
    }
    const { notifications: list } = await fetchNotifications(user.id);
    setNotifications(list);
  }, [user]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Refresh only in response to an actual change, not on a timer — listen
  // for inserts/updates/deletes on the notifications table (a send, an
  // admin edit, a single delete, or a "clear all") and re-fetch.
  // fetchNotifications already scopes results to what this user is allowed
  // to see, so a broad "something changed" trigger is safe here.
  useEffect(() => {
    if (!user) return undefined;

    const channel = supabase
      .channel(`notifications-changes-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, () => {
        refresh();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, refresh]);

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
      if (!error) refresh();
      return { error };
    },
    [user, refresh]
  );

  const update = useCallback(
    async (id, message) => {
      const { error } = await updateNotification(id, { message });
      if (!error) refresh();
      return { error };
    },
    [refresh]
  );

  const remove = useCallback(
    async (id) => {
      const { error } = await deleteNotification(id);
      if (!error) refresh();
      return { error };
    },
    [refresh]
  );

  const clearAll = useCallback(async () => {
    const { error } = await clearAllNotifications();
    if (!error) refresh();
    return { error };
  }, [refresh]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <NotificationsContext.Provider
      value={{ notifications, unreadCount, refresh, markRead, create, update, remove, clearAll }}
    >
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications() {
  return useContext(NotificationsContext);
}
