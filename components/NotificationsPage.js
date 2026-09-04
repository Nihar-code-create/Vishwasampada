import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import CreateNotificationDialog from './CreateNotificationDialog';
import EditNotificationDialog from './EditNotificationDialog';
import ConfirmDialog from './ConfirmDialog';
import SignInPrompt from './SignInPrompt';
import { COLORS, FONTS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';
import { useNotifications } from '../contexts/NotificationsContext';

function timeAgo(iso) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export default function NotificationsPage() {
  const { user, isAdmin, refreshProfile } = useAuth();
  const { notifications, markRead, remove, clearAll } = useNotifications();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingNotification, setEditingNotification] = useState(null);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    // Role changes made directly in Supabase (e.g. promoting a user to
    // admin) aren't pushed to the client — re-check on every visit here so
    // the admin-only tools reflect the current role, not just whatever was
    // true when the user last logged in.
    refreshProfile();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    notifications.filter((n) => !n.read).forEach((n) => markRead(n.id));
    // Only re-run when the set of notifications actually changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notifications.length]);

  if (!user) {
    return <SignInPrompt message="Sign in to see your notifications." />;
  }

  const handleClearAll = async () => {
    setClearing(true);
    setActionError('');
    const { error } = await clearAll();
    setClearing(false);
    setClearConfirmOpen(false);
    if (error) setActionError(error.message || 'Could not clear notifications.');
  };

  const handleDelete = async (id) => {
    setActionError('');
    const { error } = await remove(id);
    if (error) setActionError(error.message || 'Could not delete that notification.');
  };

  return (
    <View style={styles.container}>
      {isAdmin && (
        <View style={styles.adminToolbar}>
          <Pressable onPress={() => setDialogOpen(true)} style={styles.toolbarButtonWrap}>
            <GlassSurface radius={10} intensity={40} contentStyle={styles.toolbarButton}>
              <Ionicons name="add-circle-outline" size={16} color={COLORS.textPrimary} />
              <Text style={styles.toolbarButtonText}>Create Notification</Text>
            </GlassSurface>
          </Pressable>

          {notifications.length > 0 && (
            <Pressable onPress={() => setClearConfirmOpen(true)} style={styles.toolbarButtonWrap}>
              <GlassSurface radius={10} intensity={40} contentStyle={styles.toolbarButton}>
                <Ionicons name="trash-outline" size={16} color="#b91c1c" />
                <Text style={[styles.toolbarButtonText, styles.clearButtonText]}>Clear Notifications</Text>
              </GlassSurface>
            </Pressable>
          )}
        </View>
      )}

      {!!actionError && (
        <View style={styles.actionErrorRow}>
          <Text style={styles.actionErrorText}>{actionError}</Text>
          <Pressable onPress={() => setActionError('')} hitSlop={8}>
            <Ionicons name="close" size={14} color="#b91c1c" />
          </Pressable>
        </View>
      )}

      {notifications.length === 0 ? (
        <Text style={styles.empty}>No notifications yet.</Text>
      ) : (
        <View style={styles.list}>
          {notifications.map((n) => (
            <GlassSurface key={n.id} radius={16} intensity={40} contentStyle={styles.card}>
              <Text style={styles.message}>{n.message}</Text>
              <View style={styles.cardFooter}>
                <Text style={styles.time}>{timeAgo(n.created_at)}</Text>

                {isAdmin && (
                  <View style={styles.cardActions}>
                    <Pressable onPress={() => setEditingNotification(n)} hitSlop={8} style={styles.cardActionButton}>
                      <Ionicons name="pencil-outline" size={15} color="rgba(0,0,0,0.55)" />
                    </Pressable>
                    <Pressable onPress={() => handleDelete(n.id)} hitSlop={8} style={styles.cardActionButton}>
                      <Ionicons name="trash-outline" size={15} color="#b91c1c" />
                    </Pressable>
                  </View>
                )}
              </View>
            </GlassSurface>
          ))}
        </View>
      )}

      <CreateNotificationDialog visible={dialogOpen} onClose={() => setDialogOpen(false)} />

      <EditNotificationDialog
        visible={!!editingNotification}
        notification={editingNotification}
        onClose={() => setEditingNotification(null)}
      />

      <ConfirmDialog
        visible={clearConfirmOpen}
        title="Clear all notifications?"
        message="This permanently deletes every notification, for every person, from the database. This cannot be undone."
        confirmLabel={clearing ? 'Clearing...' : 'Yes, clear all'}
        cancelLabel="Cancel"
        onCancel={() => setClearConfirmOpen(false)}
        onConfirm={handleClearAll}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
  },
  adminToolbar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  toolbarButtonWrap: {
    alignSelf: 'flex-start',
  },
  toolbarButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  toolbarButtonText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: COLORS.textPrimary,
  },
  clearButtonText: {
    color: '#b91c1c',
  },
  actionErrorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(185,28,28,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(185,28,28,0.3)',
  },
  actionErrorText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#b91c1c',
  },
  list: {
    gap: 10,
  },
  card: {
    padding: 14,
  },
  message: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textPrimary,
  },
  cardFooter: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  time: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: 'rgba(0,0,0,0.45)',
  },
  cardActions: {
    flexDirection: 'row',
    gap: 14,
  },
  cardActionButton: {
    padding: 2,
  },
  empty: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: 'rgba(0,0,0,0.5)',
  },
});
