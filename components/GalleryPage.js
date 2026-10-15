import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import SignInPrompt from './SignInPrompt';
import ConfirmDialog from './ConfirmDialog';
import ImageViewerModal from './ImageViewerModal';
import { COLORS, FONTS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';
import { deleteGalleryPhoto, fetchGalleryPhotos, uploadGalleryPhoto } from '../lib/gallery';

const CONTENT_MAX_WIDTH = 640;
const CONTENT_HORIZONTAL_PADDING = 48;
const COLUMNS = 3;
const GAP = 10;

async function pickImage() {
  // Imported lazily: this native module only exists once the app has been
  // rebuilt with it included, and a top-level import would crash the whole
  // app on older builds before that rebuild happens.
  let ImagePicker;
  try {
    ImagePicker = await import('expo-image-picker');
  } catch {
    return { error: new Error('Photo upload needs an app update. Please try again after the app is updated.') };
  }
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    return { error: new Error('Photo library permission is required to upload a photo.') };
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.5,
    base64: true,
  });
  if (result.canceled || !result.assets?.[0]) return { asset: null, error: null };
  return { asset: result.assets[0], error: null };
}

export default function GalleryPage() {
  const { user, isAdmin } = useAuth();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, CONTENT_MAX_WIDTH) - CONTENT_HORIZONTAL_PADDING;
  const tileSize = Math.floor((contentWidth - GAP * (COLUMNS - 1)) / COLUMNS);

  const [photos, setPhotos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [viewerPhoto, setViewerPhoto] = useState(null);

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

  if (!user) {
    return <SignInPrompt message="Sign in to view the gallery." />;
  }

  const handleUpload = async () => {
    setError('');
    const { asset, error: pickError } = await pickImage();
    if (pickError) {
      setError(pickError.message);
      return;
    }
    if (!asset) return;

    setUploading(true);
    const { photo, error: uploadError } = await uploadGalleryPhoto(asset.base64, asset.mimeType || 'image/jpeg');
    setUploading(false);
    if (uploadError) {
      setError(uploadError.message || 'Could not upload photo.');
      return;
    }
    setPhotos((prev) => [photo, ...prev]);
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

  return (
    <View style={styles.container}>
      {isAdmin && (
        <Pressable style={styles.uploadButton} onPress={handleUpload} disabled={uploading}>
          {uploading ? (
            <ActivityIndicator size="small" color={COLORS.textOnDark} />
          ) : (
            <Ionicons name="cloud-upload-outline" size={18} color={COLORS.textOnDark} />
          )}
          <Text style={styles.uploadButtonText}>{uploading ? 'Uploading…' : 'Upload Photo'}</Text>
        </Pressable>
      )}

      {!!error && <Text style={styles.error}>{error}</Text>}

      {loading && <ActivityIndicator style={styles.loading} color={COLORS.textAccent} />}

      {!loading && photos.length === 0 && (
        <GlassSurface radius={22} intensity={45} contentStyle={styles.emptyCard}>
          <Text style={styles.empty}>No photos yet — check back soon.</Text>
        </GlassSurface>
      )}

      {!loading && photos.length > 0 && (
        <View style={styles.grid}>
          {photos.map((photo) => (
            <View key={photo.id} style={{ width: tileSize, height: tileSize }}>
              <Pressable style={styles.tilePressable} onPress={() => setViewerPhoto(photo)}>
                <GlassSurface radius={16} intensity={45} contentStyle={styles.tileContent} style={styles.tile}>
                  <Image source={{ uri: photo.url }} style={styles.image} />
                </GlassSurface>
              </Pressable>

              {isAdmin && (
                <Pressable style={styles.deleteBadge} onPress={() => setDeleteTarget(photo)} hitSlop={8}>
                  <Ionicons name="trash-outline" size={14} color="#ffffff" />
                </Pressable>
              )}
            </View>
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
  tilePressable: {
    flex: 1,
  },
  tile: {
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
