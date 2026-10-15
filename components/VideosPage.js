import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import SignInPrompt from './SignInPrompt';
import VideoUploadDialog from './VideoUploadDialog';
import VideoEditDialog from './VideoEditDialog';
import VideoDetailDialog from './VideoDetailDialog';
import VideoPlayerModal from './VideoPlayerModal';
import FadingCoverImage from './FadingCoverImage';
import { COLORS, FONTS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';
import {
  createVideoOrder,
  deleteVideo,
  fetchVideos,
  openVideo as openVideoApi,
  verifyVideoPurchase,
} from '../lib/videos';

const CONTENT_MAX_WIDTH = 640;
const CONTENT_HORIZONTAL_PADDING = 48;
const COLUMNS = 3;
const GAP = 12;

const SOCIAL_LINKS = [
  { key: 'youtube', icon: 'logo-youtube', color: '#FF0000', url: 'https://www.youtube.com/@vishwasampada326' },
  { key: 'instagram', icon: 'logo-instagram', color: '#E1306C', url: 'https://www.instagram.com/chandrasekharbalerao/' },
  { key: 'facebook', icon: 'logo-facebook', color: '#1877F2', url: 'https://www.facebook.com/chandrasekhar.balerao' },
  { key: 'whatsapp', icon: 'logo-whatsapp', color: '#25D366', url: 'https://wa.me/919441386139' },
];

export default function VideosPage() {
  const { user, isAdmin } = useAuth();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, CONTENT_MAX_WIDTH) - CONTENT_HORIZONTAL_PADDING;
  const tileSize = Math.floor((contentWidth - GAP * (COLUMNS - 1)) / COLUMNS);

  const [videos, setVideos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [openingId, setOpeningId] = useState(null);
  const [clips, setClips] = useState(null);
  const [playingClip, setPlayingClip] = useState(null);
  const [editingVideo, setEditingVideo] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    fetchVideos().then(({ videos: list, error: loadError }) => {
      if (cancelled) return;
      setVideos(list);
      setError(loadError ? loadError.message || 'Could not load videos.' : '');
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [user]);

  if (!user) {
    return <SignInPrompt message="Sign in to watch exclusive videos." />;
  }

  const selectedVideo = videos.find((v) => v.id === selectedId) ?? null;

  const openDetail = (video) => {
    setClips(null);
    setSelectedId(video.id);
  };

  const closeDetail = () => {
    setSelectedId(null);
    setClips(null);
  };

  // Mirrors BooksPage's handleRead: records the watch (or verifies purchase
  // access) then hands back every clip's signed URL. A single video opens
  // immediately, same as a book's PDF; a course instead shows the fetched
  // clip list in the detail dialog so the mod's chosen part can be picked.
  const handleWatch = async (video) => {
    setError('');
    setOpeningId(video.id);
    const { clips: fetchedClips, error: openError } = await openVideoApi(video.id);
    setOpeningId(null);

    if (openError) {
      setError(openError.message || 'Could not open this video.');
      return;
    }

    if (!video.hasAccess) {
      setVideos((prev) =>
        prev.map((v) => (v.id === video.id ? { ...v, hasAccess: true, accessCount: v.accessCount + 1 } : v))
      );
    }

    // Closes the detail dialog before opening the player rather than
    // stacking both open at once — VideoPlayerModal is its own separate
    // Modal, and two independently-open RN Modals don't reliably
    // layer/receive touches on Android (same reasoning as handleEdit above).
    if (video.kind === 'single' && fetchedClips[0]) {
      setSelectedId(null);
      setClips(null);
      setPlayingClip(fetchedClips[0]);
      return;
    }

    setClips(fetchedClips);
  };

  const handleOpenClip = (clip) => {
    setSelectedId(null);
    setClips(null);
    setPlayingClip(clip);
  };

  // Closes the detail dialog before opening the edit one rather than
  // stacking both open at once — same underlying issue as the delete
  // confirmation had: VideoEditDialog is its own separate Modal, and two
  // independently-open RN Modals don't reliably layer/receive touches on
  // Android. The video list already reflects any changes once saved
  // (handleVideoSaved), so there's nothing lost by not reopening detail.
  const handleEdit = (video) => {
    setSelectedId(null);
    setClips(null);
    setEditingVideo(video);
  };

  const handleVideoSaved = (updated) => {
    setVideos((prev) => prev.map((v) => (v.id === updated.id ? { ...v, ...updated } : v)));
  };

  // Confirmation itself lives inside VideoDetailDialog (see the note there
  // on why) — by the time this is called, the mod has already confirmed.
  const handleDeleteVideo = async (video) => {
    setDeleting(true);
    const { error: deleteError } = await deleteVideo(video.id);
    setDeleting(false);
    if (deleteError) {
      setError(deleteError.message || 'Could not delete this video.');
      return;
    }
    setVideos((prev) => prev.filter((v) => v.id !== video.id));
    closeDetail();
  };

  const handleBuy = async (video) => {
    setError('');
    setOpeningId(video.id);

    const { order, error: orderError } = await createVideoOrder(video.id);
    if (orderError) {
      setOpeningId(null);
      Alert.alert('Payment unavailable', orderError.message || 'Could not start payment.');
      return;
    }

    let RazorpayCheckout;
    try {
      RazorpayCheckout = (await import('react-native-razorpay')).default;
    } catch {
      setOpeningId(null);
      Alert.alert('Update needed', 'Payments need an app update. Please try again after the app is updated.');
      return;
    }

    let payment;
    try {
      payment = await RazorpayCheckout.open({
        key: order.keyId,
        order_id: order.orderId,
        amount: order.amount,
        currency: order.currency,
        name: 'Vishwasampada',
        description: video.title,
        prefill: { email: user?.email },
      });
    } catch (razorpayError) {
      setOpeningId(null);
      console.error('Razorpay checkout failed:', JSON.stringify(razorpayError));
      const description = razorpayError?.description || razorpayError?.error?.description || '';
      if (!/cancel/i.test(description)) {
        const code = razorpayError?.code ?? razorpayError?.error?.code;
        const detail = description || (code != null ? `Error code ${code}` : 'The payment did not go through.');
        Alert.alert('Payment failed', detail);
      }
      return;
    }

    const { error: verifyError } = await verifyVideoPurchase(video.id, {
      razorpayOrderId: payment.razorpay_order_id,
      razorpayPaymentId: payment.razorpay_payment_id,
      razorpaySignature: payment.razorpay_signature,
    });
    setOpeningId(null);

    if (verifyError) {
      setError(verifyError.message || 'Could not verify the payment.');
      return;
    }

    setVideos((prev) =>
      prev.map((v) => (v.id === video.id ? { ...v, hasAccess: true, accessCount: v.accessCount + 1 } : v))
    );
    handleWatch({ ...video, hasAccess: true });
  };

  return (
    <View style={styles.container}>
      <View style={styles.socialSection}>
        <Text style={styles.socialText}>Follow us on social media for more free videos</Text>
        <View style={styles.socialRow}>
          {SOCIAL_LINKS.map((social) => (
            <Pressable
              key={social.key}
              style={styles.socialIcon}
              onPress={() => Linking.openURL(social.url)}
              hitSlop={8}
            >
              <Ionicons name={social.icon} size={22} color={social.color} />
            </Pressable>
          ))}
        </View>
      </View>

      {isAdmin && (
        <Pressable style={styles.uploadButton} onPress={() => setUploadOpen(true)}>
          <Ionicons name="cloud-upload-outline" size={18} color={COLORS.textOnDark} />
          <Text style={styles.uploadButtonText}>Upload Videos</Text>
        </Pressable>
      )}

      {!!error && <Text style={styles.error}>{error}</Text>}

      {loading && <ActivityIndicator style={styles.loading} color={COLORS.textAccent} />}

      {!loading && videos.length === 0 && (
        <GlassSurface radius={22} intensity={45} contentStyle={styles.emptyCard}>
          <Text style={styles.empty}>No videos yet — check back soon.</Text>
        </GlassSurface>
      )}

      {!loading && videos.length > 0 && (
        <View style={styles.grid}>
          {/* Bought videos float to the top — a stable sort so everything
              else keeps its existing (newest-first) order underneath. */}
          {[...videos]
            .sort((a, b) => (b.hasAccess && !b.isFree ? 1 : 0) - (a.hasAccess && !a.isFree ? 1 : 0))
            .map((video) => (
            <Pressable key={video.id} style={{ width: tileSize }} onPress={() => openDetail(video)}>
              <GlassSurface radius={14} intensity={45} contentStyle={styles.tileContent} style={[styles.tile, { height: tileSize }]}>
                <FadingCoverImage uri={video.coverUrl} style={styles.cover} imageStyle={styles.coverImage} />
                {video.kind === 'course' && (
                  <View style={styles.courseBadge}>
                    <Ionicons name="albums-outline" size={11} color="#ffffff" />
                  </View>
                )}
              </GlassSurface>
              <Text style={styles.videoTitle} numberOfLines={2}>
                {video.title}
              </Text>
              {!video.isFree && video.hasAccess ? (
                <View style={styles.priceRow}>
                  <Text style={styles.priceStrike}>₹{video.price}</Text>
                  <Text style={styles.paidBadge}>Paid</Text>
                </View>
              ) : (
                <Text style={styles.videoPrice}>{video.isFree ? 'Free' : `₹${video.price}`}</Text>
              )}
            </Pressable>
          ))}
        </View>
      )}

      <VideoUploadDialog
        visible={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={(video) => setVideos((prev) => [video, ...prev])}
      />

      <VideoDetailDialog
        video={selectedVideo}
        isAdmin={isAdmin}
        opening={!!selectedVideo && openingId === selectedVideo.id}
        deleting={deleting}
        clips={clips}
        onClose={closeDetail}
        onWatch={handleWatch}
        onBuy={handleBuy}
        onOpenClip={handleOpenClip}
        onEdit={handleEdit}
        onDelete={handleDeleteVideo}
      />

      <VideoEditDialog
        visible={!!editingVideo}
        video={editingVideo}
        onClose={() => setEditingVideo(null)}
        onSaved={handleVideoSaved}
      />

      <VideoPlayerModal clip={playingClip} onClose={() => setPlayingClip(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
  },
  socialSection: {
    gap: 10,
    alignItems: 'center',
  },
  socialText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.textOnDark,
    textAlign: 'center',
  },
  socialRow: {
    flexDirection: 'row',
    gap: 18,
  },
  socialIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  uploadButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 46,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: COLORS.glassBorder,
    borderStyle: 'dashed',
  },
  uploadButtonText: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: COLORS.textOnDark,
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#f87171',
  },
  loading: {
    marginTop: 20,
  },
  emptyCard: {
    paddingVertical: 24,
  },
  empty: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: 'rgba(0,0,0,0.5)',
    textAlign: 'center',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GAP,
  },
  tile: {
    marginBottom: 6,
  },
  tileContent: {
    flex: 1,
    padding: 0,
  },
  cover: {
    flex: 1,
    borderRadius: 14,
  },
  coverImage: {
    borderRadius: 14,
  },
  courseBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoTitle: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: COLORS.textOnDark,
  },
  videoPrice: {
    marginTop: 2,
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: COLORS.textAccent,
  },
  priceRow: {
    marginTop: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexWrap: 'wrap',
  },
  priceStrike: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: 'rgba(0,0,0,0.4)',
    textDecorationLine: 'line-through',
  },
  paidBadge: {
    fontFamily: FONTS.bold,
    fontSize: 10,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    color: '#16a34a',
  },
});
