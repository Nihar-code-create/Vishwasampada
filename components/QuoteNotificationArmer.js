import { useEffect } from 'react';
import { rearmQuoteNotification } from '../lib/quoteNotifications';

// Mounted once at the app root, no UI. Arms the next "Quote of the day"
// notification (lib/quoteNotifications.js) on every app launch, and
// re-arms the following day's occurrence as soon as one fires — a native
// repeating trigger can't carry a different quote each day, so this is
// what keeps the schedule rolling forward instead of a single notification
// going stale after firing once.
export default function QuoteNotificationArmer() {
  useEffect(() => {
    let receivedSub;
    let responseSub;
    let cancelled = false;

    (async () => {
      let Notifications;
      try {
        Notifications = await import('expo-notifications');
      } catch {
        return;
      }
      if (cancelled) return;

      const handleData = (data) => {
        if (data?.type === 'quote-of-day') {
          rearmQuoteNotification();
        }
      };

      receivedSub = Notifications.addNotificationReceivedListener((notification) => {
        handleData(notification.request.content.data);
      });
      responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
        handleData(response.notification.request.content.data);
      });

      rearmQuoteNotification();
    })();

    return () => {
      cancelled = true;
      receivedSub?.remove();
      responseSub?.remove();
    };
  }, []);

  return null;
}
