import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import AuthModal from './AuthModal';
import VideoUploadDialog from './VideoUploadDialog';
import VideoEditDialog from './VideoEditDialog';
import VideoDetailDialog from './VideoDetailDialog';
import VideoPlayerModal from './VideoPlayerModal';
import MediaCategoryRow from './MediaCategoryRow';
import FadingCoverImage from './FadingCoverImage';
import { COLORS, FONTS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';
import { runPlayPurchase } from '../lib/playBilling';
import {
  createVideoPlayOrder,
  deleteVideo,
  fetchVideos,
  fetchPublicVideos,
  openVideo as openVideoApi,
  verifyVideoPlayPurchase,
} from '../lib/videos';

const CONTENT_MAX_WIDTH = 640;
const CONTENT_HORIZONTAL_PADDING = 48;
const COLUMNS = 3;
const GAP = 12;
const NEW_VIDEOS_KEY = '__new__';

const KIND_TABS = [
  { key: 'video', label: 'Videos' },
  { key: 'course', label: 'Courses' },
];

const SOCIAL_LINKS = [
  { key: 'youtube', icon: 'logo-youtube', color: '#FF0000', url: 'https://www.youtube.com/@vishwasampada326' },
  { key: 'instagram', icon: 'logo-instagram', color: '#E1306C', url: 'https://www.instagram.com/chandrasekharbalerao/' },
  { key: 'facebook', icon: 'logo-facebook', color: '#1877F2', url: 'https://www.facebook.com/chandrasekhar.balerao' },
  { key: 'whatsapp', icon: 'logo-whatsapp', color: '#25D366', url: 'https://wa.me/919441386139' },
];

function matchesQuery(video, query) {
  if (!query) return true;
  const q = query.toLowerCase();
  return video.title.toLowerCase().includes(q) || (video.description || '').toLowerCase().includes(q);
}

function byNewest(a, b) {
  return new Date(b.createdAt) - new Date(a.createdAt);
}

// One static grid tile for the "See All" page and search results — mirrors
// BooksPage's BookGridTile.
function VideoGridTile({ video, tileSize, tileHeight, onPress }) {
  return (
    <Pressable style={{ width: tileSize }} onPress={onPress}>
      <GlassSurface radius={14} intensity={45} contentStyle={styles.tileContent} style={[styles.tile, { height: tileHeight }]}>
        <FadingCoverImage
          uri={video.coverUrl}
          cacheCategory="video-covers"
          cacheId={video.id}
          style={styles.cover}
          imageStyle={styles.coverImage}
        />
        {video.kind === 'course' && (
          <View style={styles.courseBadge}>
            <Ionicons name="albums-outline" size={11} color="#ffffff" />
          </View>
        )}
      </GlassSurface>
      <Text style={styles.videoTitle} numberOfLines={2}>
        {video.title}
      </Text>
      <Text style={styles.videoPrice}>{video.isFree || video.freeForMod ? 'Free' : `₹${video.price}`}</Text>
    </Pressable>
  );
}

// autoOpenVideoId/onAutoOpenHandled: a shared video link opened while the
// app was already installed (see lib/share.js + web/public/share.html, the
// Netlify-hosted landing page) lands here via App.js's Linking listener,
// the same "autoOpenKey" pattern MorePage uses for the Home screen's
// feature shortcuts. Setting selectedId works even before `videos` has
// loaded or the user has signed in — selectedVideo below just resolves to
// null until both are true, at which point this video's detail opens on
// its own.
export default function VideosPage({ autoOpenVideoId, onAutoOpenHandled }) {
  const { user, isAdmin } = useAuth();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, CONTENT_MAX_WIDTH) - CONTENT_HORIZONTAL_PADDING;
  const tileSize = Math.floor((contentWidth - GAP * (COLUMNS - 1)) / COLUMNS);
  const tileHeight = Math.round((tileSize * 9) / 16);

  const [videos, setVideos] = useState([]);
  const [kindFilter, setKindFilter] = useState('video');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [openingId, setOpeningId] = useState(null);
  const [clips, setClips] = useState(null);
  const [playingClip, setPlayingClip] = useState(null);
  const [editingVideo, setEditingVideo] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);

  // Browsing state: either the row-based overview for the active kind
  // filter, or "See All" for one category (NEW_VIDEOS_KEY is the synthetic
  // "New Videos"/"New Courses" category). Each has its own search box.
  const [activeCategory, setActiveCategory] = useState(null);
  const [browseQuery, setBrowseQuery] = useState('');
  const [categoryQuery, setCategoryQuery] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    (user ? fetchVideos() : fetchPublicVideos()).then(({ videos: list, error: loadError }) => {
      if (cancelled) return;
      setVideos(list);
      setError(loadError ? loadError.message || 'Could not load videos.' : '');
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    if (!autoOpenVideoId) return;
    setClips(null);
    setSelectedId(autoOpenVideoId);
    onAutoOpenHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpenVideoId]);

  const filteredVideos = useMemo(
    () => videos.filter((v) => (kindFilter === 'course' ? v.kind === 'course' : v.kind !== 'course')),
    [videos, kindFilter]
  );
  const newVideos = useMemo(() => [...filteredVideos].sort(byNewest), [filteredVideos]);
  const categories = useMemo(
    () => [...new Set(filteredVideos.map((v) => v.category || 'Uncategorized'))].sort(),
    [filteredVideos]
  );
  const videosByCategory = useMemo(() => {
    const map = {};
    for (const cat of categories) {
      map[cat] = filteredVideos.filter((v) => (v.category || 'Uncategorized') === cat).sort(byNewest);
    }
    return map;
  }, [filteredVideos, categories]);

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
    if (!user) {
      setAuthOpen(true);
      return;
    }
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

  // Google Play's billing system rather than Razorpay, which Play's
  // payments policy requires for digital content bought inside the app.
  // A video unlocks permanently, so it's acknowledged, not consumed.
  const handleBuy = async (video) => {
    if (!user) {
      setAuthOpen(true);
      return;
    }
    setError('');
    setOpeningId(video.id);

    const { cancelled, error: purchaseError } = await runPlayPurchase({
      startOrder: () => createVideoPlayOrder(video.id),
      verify: (payload) => verifyVideoPlayPurchase(video.id, payload),
    });
    setOpeningId(null);

    // The user backed out of the Play sheet — not something to alert over.
    if (cancelled) return;
    if (purchaseError) {
      setError(purchaseError.message || 'Could not complete the payment.');
      return;
    }

    setVideos((prev) =>
      prev.map((v) => (v.id === video.id ? { ...v, hasAccess: true, accessCount: v.accessCount + 1, giftPrice: null } : v))
    );
    handleWatch({ ...video, hasAccess: true });
  };

  const openCategory = (key) => {
    setCategoryQuery('');
    setActiveCategory(key);
  };

  const backToBrowse = () => {
    setActiveCategory(null);
  };

  const newLabel = kindFilter === 'course' ? 'New Courses' : 'New Videos';

  const searchResults = browseQuery.trim()
    ? filteredVideos.filter((v) => matchesQuery(v, browseQuery)).sort(byNewest)
    : null;

  const categoryList =
    activeCategory === NEW_VIDEOS_KEY ? newVideos : activeCategory ? videosByCategory[activeCategory] || [] : [];
  const categoryTitle = activeCategory === NEW_VIDEOS_KEY ? newLabel : activeCategory;
  const categoryFiltered = categoryList.filter((v) => matchesQuery(v, categoryQuery));

  return (
    <View style={styles.container}>
      {!activeCategory && (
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
      )}

      {!activeCategory && (
        <View style={styles.kindTabs}>
          {KIND_TABS.map((tab) => (
            <Pressable
              key={tab.key}
              style={[styles.kindTab, kindFilter === tab.key && styles.kindTabActive]}
              onPress={() => setKindFilter(tab.key)}
            >
              <Text style={[styles.kindTabText, kindFilter === tab.key && styles.kindTabTextActive]}>{tab.label}</Text>
            </Pressable>
          ))}
        </View>
      )}

      {isAdmin && !activeCategory && (
        <Pressable style={styles.uploadButton} onPress={() => setUploadOpen(true)}>
          <Ionicons name="cloud-upload-outline" size={18} color={COLORS.textOnDark} />
          <Text style={styles.uploadButtonText}>Upload Videos</Text>
        </Pressable>
      )}

      {activeCategory ? (
        <View style={styles.categoryHeader}>
          <Pressable style={styles.backButton} onPress={backToBrowse} hitSlop={10}>
            <Ionicons name="chevron-back" size={20} color={COLORS.textOnDark} />
          </Pressable>
          <Text style={styles.categoryHeaderTitle}>{categoryTitle}</Text>
        </View>
      ) : null}

      <View style={styles.searchWrap}>
        <Ionicons name="search-outline" size={16} color="rgba(255,255,255,0.6)" style={styles.searchIcon} />
        <TextInput
          style={styles.searchInput}
          placeholder={activeCategory ? `Search ${categoryTitle}...` : `Search ${kindFilter === 'course' ? 'courses' : 'videos'}...`}
          placeholderTextColor="rgba(255,255,255,0.5)"
          value={activeCategory ? categoryQuery : browseQuery}
          onChangeText={activeCategory ? setCategoryQuery : setBrowseQuery}
          autoCapitalize="none"
        />
      </View>

      {!!error && <Text style={styles.error}>{error}</Text>}

      {loading && <ActivityIndicator style={styles.loading} color={COLORS.grey300} />}

      {!loading && activeCategory && (
        <ScrollView showsVerticalScrollIndicator={false}>
          {categoryFiltered.length === 0 ? (
            <GlassSurface radius={22} intensity={45} contentStyle={styles.emptyCard}>
              <Text style={styles.empty}>No videos match.</Text>
            </GlassSurface>
          ) : (
            <View style={styles.grid}>
              {categoryFiltered.map((video) => (
                <VideoGridTile
                  key={video.id}
                  video={video}
                  tileSize={tileSize}
                  tileHeight={tileHeight}
                  onPress={() => openDetail(video)}
                />
              ))}
            </View>
          )}
        </ScrollView>
      )}

      {!loading && !activeCategory && searchResults && (
        <ScrollView showsVerticalScrollIndicator={false}>
          {searchResults.length === 0 ? (
            <GlassSurface radius={22} intensity={45} contentStyle={styles.emptyCard}>
              <Text style={styles.empty}>No videos match.</Text>
            </GlassSurface>
          ) : (
            <View style={styles.grid}>
              {searchResults.map((video) => (
                <VideoGridTile
                  key={video.id}
                  video={video}
                  tileSize={tileSize}
                  tileHeight={tileHeight}
                  onPress={() => openDetail(video)}
                />
              ))}
            </View>
          )}
        </ScrollView>
      )}

      {!loading && !activeCategory && !searchResults && (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.rows}>
          {filteredVideos.length === 0 ? (
            <GlassSurface radius={22} intensity={45} contentStyle={styles.emptyCard}>
              <Text style={styles.empty}>
                {kindFilter === 'course' ? 'No courses yet — check back soon.' : 'No videos yet — check back soon.'}
              </Text>
            </GlassSurface>
          ) : (
            <>
              <MediaCategoryRow
                title={newLabel}
                items={newVideos} cacheCategory="video-covers"
                onPressItem={openDetail}
                onSeeAll={() => openCategory(NEW_VIDEOS_KEY)}
              />
              {categories.map((cat) => (
                <MediaCategoryRow
                  key={cat}
                  title={cat}
                  items={videosByCategory[cat]} cacheCategory="video-covers"
                  onPressItem={openDetail}
                  onSeeAll={() => openCategory(cat)}
                />
              ))}
            </>
          )}
        </ScrollView>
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

      <AuthModal visible={authOpen} onClose={() => setAuthOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
    flex: 1,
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
  kindTabs: {
    flexDirection: 'row',
    gap: 8,
    padding: 4,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  kindTab: {
    flex: 1,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kindTabActive: {
    backgroundColor: COLORS.textAccent,
  },
  kindTabText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: COLORS.textOnDark,
  },
  kindTabTextActive: {
    color: '#1c1408',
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
  categoryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  backButton: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryHeaderTitle: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    color: COLORS.textOnDark,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 42,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    paddingHorizontal: 12,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    height: '100%',
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: COLORS.textOnDark,
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: COLORS.grey100,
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
  rows: {
    gap: 20,
    paddingBottom: 12,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GAP,
    paddingBottom: 12,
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
    color: COLORS.grey100,
  },
});
