import { useState } from 'react';
import {
  ActivityIndicator,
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
import { shareBook } from '../lib/share';

function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString();
}

export default function BookDetailDialog({
  book,
  isAdmin,
  opening,
  downloading,
  deleting,
  onClose,
  onRead,
  onBuy,
  onDownload,
  onBuyDownload,
  onEdit,
  onDelete,
}) {
  const { height: windowHeight } = useWindowDimensions();
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  if (!book) return null;

  const canRead = book.isFree || book.hasAccess;
  const canDownload = book.downloadPrice != null || (book.freeForMod && book.hasDownloadAccess);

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

          <View style={styles.adminActions}>
            <Pressable style={styles.adminActionButton} onPress={() => shareBook(book)} hitSlop={8}>
              <Ionicons name="share-social-outline" size={16} color="rgba(0,0,0,0.6)" />
            </Pressable>
            {isAdmin && (
              <>
                <Pressable style={styles.adminActionButton} onPress={() => onEdit(book)} hitSlop={8}>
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
            <FadingCoverImage uri={book.coverUrl} style={styles.cover} imageStyle={styles.coverImage} />

            <Text style={styles.title}>{book.title}</Text>
            <Text style={styles.language}>{book.language}</Text>

            <View style={[styles.badge, book.isFree || book.freeForMod ? styles.badgeFree : styles.badgePaid]}>
              {book.freeForMod ? <Text style={styles.badgeText}>Free</Text> : !book.isFree && book.hasAccess ? (
                <Text style={styles.badgeText}>
                  <Text style={styles.badgeStrike}>₹{book.price}</Text> Paid
                </Text>
              ) : !book.isFree && book.giftPrice != null ? (
                <Text style={styles.badgeText}>
                  <Text style={styles.badgeStrike}>₹{book.price}</Text> ₹{book.giftPrice}
                </Text>
              ) : (
                <Text style={styles.badgeText}>{book.isFree ? 'Free' : `₹${book.price}`}</Text>
              )}
            </View>

            {!!book.description && <Text style={styles.description}>{book.description}</Text>}

            <View style={styles.metaRow}>
              {isAdmin && <Text style={styles.meta}>Uploaded {formatDate(book.createdAt)}</Text>}
              <Text style={styles.meta}>
                {book.accessCount} {book.isFree ? 'read this' : 'bought this'}
              </Text>
            </View>

            <Pressable
              style={styles.actionButton}
              onPress={() => (canRead ? onRead(book) : onBuy(book))}
              disabled={opening}
            >
              {opening ? (
                <ActivityIndicator size="small" color="#1c1408" />
              ) : (
                <Text style={styles.actionButtonText}>
                  {canRead ? 'Read' : `Buy for ₹${book.giftPrice ?? book.price}`}
                </Text>
              )}
            </Pressable>

            {canDownload && (
              <Pressable
                style={styles.downloadButton}
                onPress={() => (book.hasDownloadAccess ? onDownload(book) : onBuyDownload(book))}
                disabled={downloading}
              >
                {downloading ? (
                  <ActivityIndicator size="small" color={COLORS.textPrimary} />
                ) : (
                  <Text style={styles.downloadButtonText}>
                    {book.hasDownloadAccess ? 'Download' : `Download for ₹${book.giftDownloadPrice ?? book.downloadPrice}`}
                  </Text>
                )}
              </Pressable>
            )}
          </ScrollView>
        </GlassSurface>
      </View>

      {/* Rendered inside this same Modal, not as a sibling one in
          BooksPage — RN's Modal paints in its own native layer above the
          regular view hierarchy, so a separate plain-View overlay
          (ConfirmDialog isn't a Modal itself) opened from the page
          underneath would render behind this dialog instead of on top of
          it. */}
      <ConfirmDialog
        visible={confirmDeleteOpen}
        title="Delete this book?"
        message="This removes it for everyone. This cannot be undone."
        confirmLabel={deleting ? 'Deleting...' : 'Delete'}
        cancelLabel="Cancel"
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={() => {
          setConfirmDeleteOpen(false);
          onDelete(book);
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
  adminActions: {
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
    width: 140,
    height: 140,
    borderRadius: 16,
    alignSelf: 'center',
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
  downloadButton: {
    marginTop: 10,
    height: 44,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  downloadButtonText: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
});
