import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import SignInPrompt from './SignInPrompt';
import ConfirmDialog from './ConfirmDialog';
import ImageViewerModal from './ImageViewerModal';
import { COLORS, FONTS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';
import { deleteGalleryPhoto, fetchGalleryPhotos, reorderGalleryPhotos, uploadGalleryPhoto } from '../lib/gallery';
import { useCachedUri } from '../lib/mediaCache';

const CONTENT_MAX_WIDTH = 640;
const CONTENT_HORIZONTAL_PADDING = 48;
const COLUMNS = 3;
const GAP = 10;
const LONG_PRESS_MS = 350;

function clamp(value, min, max) {
  'worklet';
  return Math.min(max, Math.max(min, value));
}

function cellX(index, tileSize, gap) {
  'worklet';
  return (index % COLUMNS) * (tileSize + gap);
}

function cellY(index, tileSize, gap) {
  'worklet';
  return Math.floor(index / COLUMNS) * (tileSize + gap);
}

async function pickImages() {
  // Imported lazily: this native module only exists once the app has been
  // rebuilt with it included, and a top-level import would crash the whole
  // app on older builds before that rebuild happens.
  let ImagePicker;
  try {
    ImagePicker = await import('expo-image-picker');
  } catch {
    return { assets: [], error: new Error('Photo upload needs an app update. Please try again after the app is updated.') };
  }
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    return { assets: [], error: new Error('Photo library permission is required to upload a photo.') };
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.5,
    base64: true,
    allowsMultipleSelection: true,
    selectionLimit: 0,
    orderedSelection: true,
  });
  if (result.canceled || !result.assets?.length) return { assets: [], error: null };
  return { assets: result.assets, error: null };
}

// One draggable tile. `positions` is a shared id->index map for the whole
// grid; dragging only ever mutates that shared value (reassigned, never
// patched in place, so useAnimatedStyle picks up the change), and the new
// order is pushed to the server as soon as the drag ends — there's no
// separate Save step. Only a mod (canDrag) gets the long-press gesture;
// everyone else keeps the plain tap-to-view Pressable.
function GalleryTile({ photo, index, count, tileSize, positions, draggingId, canDrag, onPress, onDelete, onReordered }) {
  const { id } = photo;
  const imageUri = useCachedUri('gallery', photo.id, photo.url);
  const startIndex = useSharedValue(index);
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);

  const pan = Gesture.Pan()
    .activateAfterLongPress(LONG_PRESS_MS)
    .onStart(() => {
      startIndex.value = positions.value[id];
      draggingId.value = id;
    })
    .onUpdate((e) => {
      dragX.value = e.translationX;
      dragY.value = e.translationY;
      const startCol = startIndex.value % COLUMNS;
      const startRow = Math.floor(startIndex.value / COLUMNS);
      const col = clamp(Math.round(startCol + dragX.value / tileSize), 0, COLUMNS - 1);
      const row = Math.round(startRow + dragY.value / tileSize);
      const newIndex = clamp(row * COLUMNS + col, 0, count - 1);
      const oldIndex = positions.value[id];
      if (newIndex !== oldIndex) {
        const updated = { ...positions.value };
        Object.keys(updated).forEach((key) => {
          if (key === id) return;
          const idx = updated[key];
          if (oldIndex < newIndex) {
            if (idx > oldIndex && idx <= newIndex) updated[key] = idx - 1;
          } else if (idx >= newIndex && idx < oldIndex) {
            updated[key] = idx + 1;
          }
        });
        updated[id] = newIndex;
        positions.value = updated;
      }
    })
    .onEnd(() => {
      dragX.value = withTiming(0, { duration: 150 });
      dragY.value = withTiming(0, { duration: 150 });
      draggingId.value = null;
      runOnJS(onReordered)();
    });

  const tap = Gesture.Tap().onEnd(() => {
    runOnJS(onPress)();
  });

  const animatedStyle = useAnimatedStyle(() => {
    const isDragging = draggingId.value === id;
    const idx = positions.value[id] ?? index;
    const restX = cellX(idx, tileSize, GAP);
    const restY = cellY(idx, tileSize, GAP);
    const baseX = cellX(startIndex.value, tileSize, GAP);
    const baseY = cellY(startIndex.value, tileSize, GAP);
    return {
      transform: [
        { translateX: isDragging ? baseX + dragX.value : withTiming(restX, { duration: 200 }) },
        { translateY: isDragging ? baseY + dragY.value : withTiming(restY, { duration: 200 }) },
        { scale: withTiming(isDragging ? 1.06 : 1, { duration: 150 }) },
      ],
      zIndex: isDragging ? 10 : 1,
      shadowOpacity: isDragging ? 0.35 : 0,
    };
  });

  const content = (
    <GlassSurface radius={16} intensity={45} contentStyle={styles.tileContent} style={styles.tileSurface}>
      <Image source={{ uri: imageUri }} style={styles.image} />
    </GlassSurface>
  );

  return (
    <Animated.View style={[styles.tile, { width: tileSize, height: tileSize }, animatedStyle]}>
      {canDrag ? (
        <GestureDetector gesture={Gesture.Exclusive(pan, tap)}>
          <View style={styles.tilePressable}>{content}</View>
        </GestureDetector>
      ) : (
        <Pressable style={styles.tilePressable} onPress={onPress}>
          {content}
        </Pressable>
      )}

      {canDrag && (
        <Pressable style={styles.deleteBadge} onPress={onDelete} hitSlop={8}>
          <Ionicons name="trash-outline" size={14} color="#ffffff" />
        </Pressable>
      )}
    </Animated.View>
  );
}

// autoOpenPhotoId/onAutoOpenHandled: a shared gallery link opened while the
// app was already installed (see lib/share.js + web/public/share.html, the
// Netlify-hosted landing page) lands here via App.js's Linking listener —
// same "autoOpenKey" pattern VideosPage uses for a shared video link.
// Unlike selectedId there, ImageViewerModal takes the full photo object
// rather than an id, so this waits for `photos` to actually contain a
// matching entry before opening the viewer.
export default function GalleryPage({ autoOpenPhotoId, onAutoOpenHandled }) {
  const { user, isAdmin } = useAuth();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, CONTENT_MAX_WIDTH) - CONTENT_HORIZONTAL_PADDING;
  const tileSize = Math.floor((contentWidth - GAP * (COLUMNS - 1)) / COLUMNS);

  const [photos, setPhotos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  // { done, total } while a multi-photo upload is in flight, else null.
  const [uploadProgress, setUploadProgress] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [viewerPhoto, setViewerPhoto] = useState(null);

  const positions = useSharedValue({});
  const draggingId = useSharedValue(null);

  useEffect(() => {
    positions.value = Object.fromEntries(photos.map((p, i) => [p.id, i]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photos]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    fetchGalleryPhotos().then(({ photos: list, error: loadError }) => {
      if (cancelled) return;
      setPhotos(list);
      setError(loadError ? loadError.message || 'Could not load the gallery.' : '');
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    if (!autoOpenPhotoId) return;
    const photo = photos.find((p) => p.id === autoOpenPhotoId);
    if (!photo) return;
    setViewerPhoto(photo);
    onAutoOpenHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpenPhotoId, photos]);

  if (!user) {
    return <SignInPrompt message="Sign in to view the gallery." />;
  }

  const handleUpload = async () => {
    setError('');
    const { assets, error: pickError } = await pickImages();
    if (pickError) {
      setError(pickError.message);
      return;
    }
    if (!assets.length) return;

    // Uploaded one at a time, not batched into one request: the upload
    // route is the base64-body path capped by Lambda's ~6MB synchronous
    // payload limit, and a handful of full-size photos would blow past
    // that if sent together.
    setUploadProgress({ done: 0, total: assets.length });
    for (let i = 0; i < assets.length; i += 1) {
      const asset = assets[i];
      const { photo, error: uploadError } = await uploadGalleryPhoto(asset.base64, asset.mimeType || 'image/jpeg');
      if (uploadError) {
        setError(uploadError.message || 'Could not upload photo.');
        break;
      }
      setPhotos((prev) => [photo, ...prev]);
      setUploadProgress({ done: i + 1, total: assets.length });
    }
    setUploadProgress(null);
  };

  const handleConfirmDelete = async () => {
    const target = deleteTarget;
    setDeleteTarget(null);
    setPhotos((prev) => prev.filter((p) => p.id !== target.id));
    const { error: deleteError } = await deleteGalleryPhoto(target.id);
    if (deleteError) {
      setError('Could not delete photo. Try again.');
      fetchGalleryPhotos().then(({ photos: list }) => setPhotos(list));
    }
  };

  const handleReordered = () => {
    const order = Object.entries(positions.value)
      .sort((a, b) => a[1] - b[1])
      .map(([id]) => id);
    setPhotos((prev) => {
      const byId = Object.fromEntries(prev.map((p) => [p.id, p]));
      return order.map((id) => byId[id]).filter(Boolean);
    });
    reorderGalleryPhotos(order).then(({ error: reorderError }) => {
      if (reorderError) setError('Could not save the new order.');
    });
  };

  return (
    <View style={styles.container}>
      {isAdmin && (
        <Pressable style={styles.uploadButton} onPress={handleUpload} disabled={!!uploadProgress}>
          {uploadProgress ? (
            <ActivityIndicator size="small" color={COLORS.textOnDark} />
          ) : (
            <Ionicons name="cloud-upload-outline" size={18} color={COLORS.textOnDark} />
          )}
          <Text style={styles.uploadButtonText}>
            {uploadProgress ? `Uploading ${uploadProgress.done}/${uploadProgress.total}…` : 'Upload Photos'}
          </Text>
        </Pressable>
      )}

      {isAdmin && photos.length > 1 && <Text style={styles.hint}>Long-press a photo to drag and reorder.</Text>}

      {!!error && <Text style={styles.error}>{error}</Text>}

      {loading && <ActivityIndicator style={styles.loading} color={COLORS.textAccent} />}

      {!loading && photos.length === 0 && (
        <GlassSurface radius={22} intensity={45} contentStyle={styles.emptyCard}>
          <Text style={styles.empty}>No photos yet — check back soon.</Text>
        </GlassSurface>
      )}

      {!loading && photos.length > 0 && (
        <View style={[styles.grid, { height: Math.ceil(photos.length / COLUMNS) * (tileSize + GAP) - GAP }]}>
          {photos.map((photo, index) => (
            <GalleryTile
              key={photo.id}
              photo={photo}
              index={index}
              count={photos.length}
              tileSize={tileSize}
              positions={positions}
              draggingId={draggingId}
              canDrag={isAdmin}
              onPress={() => setViewerPhoto(photo)}
              onDelete={() => setDeleteTarget(photo)}
              onReordered={handleReordered}
            />
          ))}
        </View>
      )}

      <ConfirmDialog
        visible={!!deleteTarget}
        title="Delete this photo?"
        message="This removes it from the gallery for everyone. This cannot be undone."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />

      <ImageViewerModal photo={viewerPhoto} onClose={() => setViewerPhoto(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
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
  hint: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: 'rgba(255,255,255,0.6)',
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
    position: 'relative',
  },
  tile: {
    position: 'absolute',
    left: 0,
    top: 0,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 10,
    elevation: 4,
  },
  tilePressable: {
    flex: 1,
  },
  tileSurface: {
    flex: 1,
  },
  tileContent: {
    flex: 1,
    padding: 0,
  },
  image: {
    flex: 1,
    borderRadius: 16,
  },
  deleteBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
