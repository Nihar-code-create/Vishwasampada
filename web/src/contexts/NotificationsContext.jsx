import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { getNotifications, postMarkNotificationRead } from '../lib/api';

const NotificationsContext = createContext(null);

// Same notifications/notification_reads tables the app polls (see
// contexts/NotificationsContext.js there) — there's no websocket/push
// channel on this backend, so both clients just poll. 15s here rather than
// the app's 5s: a browser tab tends to stay open far longer than someone
// glancing at the app, so this trades a little latency for a lot fewer
// requests, and polling pauses entirely while the tab isn't visible.
const POLL_INTERVAL_MS = 15_000;

export function NotificationsProvider({ children }) {
  const { isSignedIn } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const timerRef = useRef(null);

  const refresh = useCallback(async () => {
    if (!isSignedIn) {
      setNotifications([]);
      return;
    }
    try {
      const { notifications: list } = await getNotifications();
      setNotifications(list);
    } catch {
      // A transient failure just skips this poll tick — next one retries.
    }
  }, [isSignedIn]);

  useEffect(() => {
    refresh();
    function startPolling() {
      if (timerRef.current) return;
      timerRef.current = setInterval(refresh, POLL_INTERVAL_MS);
    }
    function stopPolling() {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    function onVisibility() {
      if (document.hidden) stopPolling();
      else {
        refresh();
        startPolling();
      }
    }
    startPolling();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stopPolling();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [refresh]);

  const markRead = useCallback(async (id) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    try {
      await postMarkNotificationRead(id);
    } catch {
      refresh();
    }
  }, [refresh]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <NotificationsContext.Provider value={{ notifications, unreadCount, refresh, markRead }}>
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications() {
  const ctx = useContext(NotificationsContext);
  if (!ctx) throw new Error('useNotifications must be used inside <NotificationsProvider>');
  return ctx;
}
