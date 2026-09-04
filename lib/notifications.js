import { supabase } from './supabase';

export async function fetchUsers(query) {
  let request = supabase
    .from('profiles')
    .select('id, full_name, pfp_number')
    .order('full_name', { ascending: true })
    .limit(50);

  if (query && query.trim()) {
    request = request.ilike('full_name', `%${query.trim()}%`);
  }

  const { data, error } = await request;
  return { users: data ?? [], error };
}

export async function sendNotification({ senderId, recipientId, message }) {
  const { error } = await supabase.from('notifications').insert({
    sender_id: senderId,
    recipient_id: recipientId,
    message,
  });
  return { error };
}

export async function fetchNotifications(userId) {
  const { data, error } = await supabase
    .from('notifications')
    .select('id, message, created_at, recipient_id, sender_id')
    .or(`recipient_id.is.null,recipient_id.eq.${userId}`)
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) return { notifications: [], error };

  const { data: reads } = await supabase
    .from('notification_reads')
    .select('notification_id')
    .eq('user_id', userId);

  const readIds = new Set((reads ?? []).map((r) => r.notification_id));
  const notifications = (data ?? []).map((n) => ({ ...n, read: readIds.has(n.id) }));

  return { notifications, error: null };
}

export async function markNotificationRead(notificationId, userId) {
  const { error } = await supabase
    .from('notification_reads')
    .upsert({ notification_id: notificationId, user_id: userId }, { onConflict: 'notification_id,user_id' });
  return { error };
}

export async function updateNotification(notificationId, { message }) {
  const { error } = await supabase.from('notifications').update({ message }).eq('id', notificationId);
  return { error };
}

export async function deleteNotification(notificationId) {
  const { error } = await supabase.from('notifications').delete().eq('id', notificationId);
  return { error };
}

// notification_reads rows cascade-delete with their notification, so this
// alone clears read state too.
export async function clearAllNotifications() {
  const { error } = await supabase.from('notifications').delete().not('id', 'is', null);
  return { error };
}
