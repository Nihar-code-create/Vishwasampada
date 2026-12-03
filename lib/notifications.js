import {
  deleteAllNotificationsApi,
  deleteNotificationApi,
  getNotifications,
  getSentNotifications,
  getUsers,
  patchNotification,
  postNotification,
  postNotificationRead,
} from './api';

export async function fetchUsers(query) {
  try {
    const { users } = await getUsers(query);
    return { users, error: null };
  } catch (error) {
    return { users: [], error };
  }
}

export async function sendNotification({ recipientId, message, targetOccupation, targetSchoolId }) {
  try {
    await postNotification({ recipientId, message, targetOccupation, targetSchoolId });
    return { error: null };
  } catch (error) {
    return { error };
  }
}

export async function fetchNotifications(_userId) {
  try {
    const { notifications } = await getNotifications();
    return { notifications, error: null };
  } catch (error) {
    return { notifications: [], error };
  }
}

export async function fetchSentNotifications() {
  try {
    const { notifications } = await getSentNotifications();
    return { notifications, error: null };
  } catch (error) {
    return { notifications: [], error };
  }
}

export async function markNotificationRead(notificationId, _userId) {
  try {
    await postNotificationRead(notificationId);
    return { error: null };
  } catch (error) {
    return { error };
  }
}

export async function updateNotification(notificationId, { message }) {
  try {
    await patchNotification(notificationId, { message });
    return { error: null };
  } catch (error) {
    return { error };
  }
}

export async function deleteNotification(notificationId) {
  try {
    await deleteNotificationApi(notificationId);
    return { error: null };
  } catch (error) {
    return { error };
  }
}

export async function clearAllNotifications() {
  try {
    await deleteAllNotificationsApi();
    return { error: null };
  } catch (error) {
    return { error };
  }
}
