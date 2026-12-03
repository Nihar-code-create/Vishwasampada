import { useNotifications } from '../contexts/NotificationsContext';
import './ContentPage.css';
import './Notifications.css';

export default function Notifications() {
  const { notifications, markRead } = useNotifications();

  return (
    <div className="container content-page">
      <div className="content-page__header">
        <h1>Notifications</h1>
      </div>

      {notifications.length === 0 && <p className="content-page__empty">You're all caught up.</p>}

      <div className="stack notif-list">
        {notifications.map((n) => (
          <button
            key={n.id}
            className={`glass notif-item ${n.read ? '' : 'notif-item--unread'}`}
            onClick={() => !n.read && markRead(n.id)}
          >
            {!n.read && <span className="notif-item__dot" />}
            <div>
              <p>{n.message}</p>
              <span className="text-grey notif-item__time">
                {new Date(n.created_at).toLocaleString()}
              </span>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
