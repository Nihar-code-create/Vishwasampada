import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Image, Modal, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import ConfirmDialog from './ConfirmDialog';
import { useAuth } from '../contexts/AuthContext';
import { deleteHomeBanner, fetchHomeBanner } from '../lib/homeBanner';

// There's no realtime push channel on this backend (same reasoning as
// NotificationsContext), so a newly published update is picked up here by
// polling instead. Banners change rarely, so this is far less frequent
// than the notifications poll.
const POLL_INTERVAL_MS = 20_000;

// Shown below the streak chip to every signed-in role, mod included — a mod
// also gets a delete control right on it, in addition to replacing it from
// the Give an Update dialog (see GiveUpdateDialog).
export default function HomeBannerDisplay() {
  const { user, isAdmin } = useAuth();
  const [banner, setBanner] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const refresh = useCallback(async () => {
    if (!user) {
      setBanner(null);
      return;
    }
    const { banner: b } = await fetchHomeBanner();
    setBanner(b);
  }, [user]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (!user) return undefined;
    const interval = setInterval(refresh, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [user, refresh]);

  useEffect(() => {
    if (!user) return undefined;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => subscription.remove();
  }, [user, refresh]);

  // Hides itself right when endsAt passes, rather than waiting for the next poll.
  useEffect(() => {
    if (!banner?.endsAt) return undefined;
    const ms = new Date(banner.endsAt).getTime() - Date.now();
    if (ms <= 0) {
      setBanner(null);
      return undefined;
    }
    const timeout = setTimeout(() => setBanner(null), ms);
    return () => clearTimeout(timeout);
  }, [banner?.endsAt]);

  const handleDelete = async () => {
    setDeleting(true);
    const { error } = await deleteHomeBanner();
    setDeleting(false);
    setConfirmOpen(false);
    if (!error) setBanner(null);
  };

  if (!banner) return null;

  return (
    <>
      <GlassSurface radius={20} style={styles.wrap} contentStyle={styles.content}>
        <Image source={{ uri: banner.url }} style={styles.image} resizeMode="cover" />

        {isAdmin && (
          <Pressable style={styles.deleteButton} onPress={() => setConfirmOpen(true)} disabled={deleting} hitSlop={8}>
            {deleting ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <Ionicons name="trash-outline" size={16} color="#ffffff" />
            )}
          </Pressable>
        )}
      </GlassSurface>

      {/* ConfirmDialog is a plain View, not a Modal — HomeBannerDisplay sits
          directly in the page's scroll content with no Modal of its own, so
          this wraps it in one (same reasoning as BookDetailDialog/
          VideoDetailDialog's nested ConfirmDialog, just from the other
          direction) to make it actually overlay the whole screen. */}
      <Modal visible={confirmOpen} transparent animationType="fade" onRequestClose={() => setConfirmOpen(false)}>
        <ConfirmDialog
          visible={confirmOpen}
          title="Delete this update?"
          message="This removes the banner from everyone's Home page immediately."
          confirmLabel={deleting ? 'Deleting...' : 'Delete'}
          cancelLabel="Cancel"
          onCancel={() => setConfirmOpen(false)}
          onConfirm={handleDelete}
        />
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  wrap: {
    overflow: 'hidden',
  },
  content: {
    padding: 0,
  },
  image: {
    width: '100%',
    aspectRatio: 16 / 9,
  },
  deleteButton: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
});
