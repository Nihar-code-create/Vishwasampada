import { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import FadingCoverImage from './FadingCoverImage';
import ConfirmDialog from './ConfirmDialog';
import { COLORS, FONTS } from '../constants/theme';
import { shareVideo } from '../lib/share';

function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString();
}

// video.kind === 'single' auto-opens its one clip the moment access is
// confirmed (see VideosPage's handleWatch) — this dialog only ever shows a
// pickable clip list for a 'course', once onWatch has fetched them.
export default function VideoDetailDialog({
  video,
  isAdmin,
  opening,
  deleting,
  clips,
  onClose,
  onWatch,
  onBuy,
  onOpenClip,
  onEdit,
  onDelete,
}) {
  const { height: windowHeight } = useWindowDimensions();
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  if (!video) return null;

  const canWatch = video.isFree || video.hasAccess;
  const showClipList = video.kind === 'course' && Array.isArray(clips) && clips.length > 0;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />

      <View style={styles.centerWrap} pointerEvents="box-none">
        <GlassSurface
          radius={24}
          intensity={100}
          overlayOpacity={1}
          style={styles.card}
          contentStyle={styles.cardContent}
        >
          <Pressable style={styles.closeButton} onPress={onClose} hitSlop={10}>
            <Ionicons name="close" size={20} color={COLORS.textPrimary} />
          </Pressable>

          <View style={styles.topLeftActions}>
            <Pressable style={styles.adminActionButton} onPress={() => shareVideo(video)} hitSlop={8}>
              <Ionicons name="share-social-outline" size={16} color="rgba(0,0,0,0.6)" />
            </Pressable>
            {isAdmin && (
              <>
                <Pressable style={styles.adminActionButton} onPress={() => onEdit(video)} hitSlop={8}>
                  <Ionicons name="pencil-outline" size={16} color="rgba(0,0,0,0.6)" />
                </Pressable>
                <Pressable style={styles.adminActionButton} onPress={() => setConfirmDeleteOpen(true)} hitSlop={8}>
                  <Ionicons name="trash-outline" size={16} color="#b91c1c" />
                </Pressable>
              </>
            )}
          </View>

          <ScrollView
            style={{ maxHeight: Math.round(windowHeight * 0.6) }}
            showsVerticalScrollIndicator={false}
          >
            <FadingCoverImage uri={video.coverUrl} style={styles.cover} imageStyle={styles.coverImage} />

            <Text style={styles.title}>{video.title}</Text>
            <Text style={styles.language}>
              {video.language}
              {video.kind === 'course' ? ` · ${video.clipCount} ${video.clipCount === 1 ? 'part' : 'parts'}` : ''}
            </Text>

            <View style={[styles.badge, video.isFree || video.freeForMod ? styles.badgeFree : styles.badgePaid]}>
              {video.freeForMod ? <Text style={styles.badgeText}>Free</Text> : !video.isFree && video.hasAccess ? (
                <Text style={styles.badgeText}>
                  <Text style={styles.badgeStrike}>₹{video.price}</Text> Paid
                </Text>
              ) : !video.isFree && video.giftPrice != null ? (
                <Text style={styles.badgeText}>
                  <Text style={styles.badgeStrike}>₹{video.price}</Text> ₹{video.giftPrice}
                </Text>
              ) : (
                <Text style={styles.badgeText}>{video.isFree ? 'Free' : `₹${video.price}`}</Text>
              )}
            </View>

            {!!video.description && <Text style={styles.description}>{video.description}</Text>}

            <View style={styles.metaRow}>
              {isAdmin && <Text style={styles.meta}>Uploaded {formatDate(video.createdAt)}</Text>}
              <Text style={styles.meta}>
                {video.accessCount} {video.isFree ? 'watched this' : 'bought this'}
              </Text>
            </View>

            {showClipList ? (
              <View style={styles.clipList}>
                {clips.map((clip, index) => (
                  <Pressable key={clip.id} style={styles.clipRow} onPress={() => onOpenClip(clip)}>
                    <Image source={{ uri: clip.thumbnailUrl }} style={styles.clipThumb} />
                    <Text style={styles.clipTitle} numberOfLines={1}>
                      {index + 1}. {clip.title}
                    </Text>
                    <Ionicons name="play-circle-outline" size={22} color={COLORS.textAccent} />
                  </Pressable>
                ))}
              </View>
            ) : (
              <Pressable
                style={styles.actionButton}
                onPress={() => (canWatch ? onWatch(video) : onBuy(video))}
                disabled={opening}
              >
                {opening ? (
                  <ActivityIndicator size="small" color="#1c1408" />
                ) : (
                  <Text style={styles.actionButtonText}>
                    {canWatch
                      ? video.kind === 'course'
                        ? 'View Lessons'
                        : 'Watch'
                      : `Buy for ₹${video.giftPrice ?? video.price}`}
                  </Text>
                )}
              </Pressable>
            )}
          </ScrollView>
        </GlassSurface>
      </View>

      {/* Rendered inside this same Modal, not as a sibling one in VideosPage
          — RN's Modal paints in its own native layer above the regular view
          hierarchy, so a separate plain-View overlay (ConfirmDialog isn't a
          Modal itself) opened from the page underneath would render behind
          this dialog instead of on top of it. */}
      <ConfirmDialog
        visible={confirmDeleteOpen}
        title="Delete this video?"
        message="This removes it (and every clip in it) for everyone. This cannot be undone."
        confirmLabel={deleting ? 'Deleting...' : 'Delete'}
        cancelLabel="Cancel"
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={() => {
          setConfirmDeleteOpen(false);
          onDelete(video);
        }}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  centerWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    maxHeight: '85%',
    backgroundColor: '#ffffff',
  },
  cardContent: {
    padding: 20,
  },
  closeButton: {
    position: 'absolute',
    top: 12,
    right: 12,
    zIndex: 1,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
  topLeftActions: {
    position: 'absolute',
    top: 12,
    left: 12,
    zIndex: 1,
    flexDirection: 'row',
    gap: 8,
  },
  adminActionButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
  cover: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: 16,
    marginBottom: 16,
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
  coverImage: {
    borderRadius: 16,
  },
  title: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  language: {
    marginTop: 4,
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: 'rgba(0,0,0,0.5)',
    textAlign: 'center',
  },
  badge: {
    alignSelf: 'center',
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  badgeFree: {
    backgroundColor: 'rgba(22,163,74,0.15)',
  },
  badgePaid: {
    backgroundColor: 'rgba(212,175,55,0.2)',
  },
  badgeText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: COLORS.textPrimary,
  },
  badgeStrike: {
    textDecorationLine: 'line-through',
    color: 'rgba(0,0,0,0.4)',
  },
  description: {
    marginTop: 14,
    fontFamily: FONTS.regular,
    fontSize: 13,
    lineHeight: 19,
    color: 'rgba(0,0,0,0.65)',
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 12,
    marginTop: 14,
  },
  meta: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: 'rgba(0,0,0,0.45)',
  },
  actionButton: {
    marginTop: 18,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.textAccent,
  },
  actionButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#1c1408',
  },
  clipList: {
    marginTop: 18,
    gap: 8,
  },
  clipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.04)',
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.1)',
  },
  clipThumb: {
    width: 44,
    height: 44,
    borderRadius: 8,
    backgroundColor: 'rgba(0,0,0,0.08)',
  },
  clipTitle: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
});
