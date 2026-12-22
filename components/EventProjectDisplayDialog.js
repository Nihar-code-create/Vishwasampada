import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import CircularProgress from './CircularProgress';
import { COLORS, FONTS } from '../constants/theme';
import { presignAndUploadEventSubmissionPhoto, submitEventForm } from '../lib/events';

const MIN_PHOTOS = 4;
const FIELDS = [
  { key: 'projectName', label: 'Project name', placeholder: 'Project name' },
  { key: 'description', label: 'Description', placeholder: 'Describe your project', multiline: true },
  { key: 'fullName', label: 'Your name', placeholder: 'Full name' },
  { key: 'className', label: 'Class', placeholder: 'Class' },
  { key: 'section', label: 'Section', placeholder: 'Section' },
  { key: 'school', label: 'School', placeholder: 'School name' },
  { key: 'schoolAddress', label: 'School address', placeholder: 'School address', multiline: true },
];

// Same uncropped picker as Gallery's — no allowsEditing/aspect.
async function pickPhoto() {
  let ImagePicker;
  try {
    ImagePicker = await import('expo-image-picker');
  } catch {
    return { error: new Error('Photo upload needs an app update. Please try again after the app is updated.') };
  }
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    return { error: new Error('Photo library permission is required to choose a photo.') };
  }
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
  if (result.canceled || !result.assets?.[0]) return { asset: null, error: null };
  const asset = result.assets[0];
  return { asset: { uri: asset.uri, mimeType: asset.mimeType || 'image/jpeg' }, error: null };
}

// Fixed schema, not mod-customizable — project name, >=4 photos,
// description, and the submitter's name/class/section/school/address, all
// plain text (deliberately not wired to SchoolPicker's type-ahead search).
export default function EventProjectDisplayDialog({ visible, event, onClose, onSubmitted }) {
  const [form, setForm] = useState({});
  const [photos, setPhotos] = useState([]); // [{uri, key, progress}]
  const [pickingPhoto, setPickingPhoto] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (visible) {
      setForm({});
      setPhotos([]);
      setError('');
    }
  }, [visible, event]);

  if (!visible || !event) return null;

  const update = (key) => (text) => setForm((f) => ({ ...f, [key]: text }));
  const readyPhotoCount = photos.filter((p) => p.key).length;

  const handleAddPhoto = async () => {
    setError('');
    setPickingPhoto(true);
    const { asset, error: pickError } = await pickPhoto();
    setPickingPhoto(false);
    if (pickError) {
      setError(pickError.message);
      return;
    }
    if (!asset) return;

    const localId = `${Date.now()}-${Math.random()}`;
    setPhotos((prev) => [...prev, { localId, uri: asset.uri, key: null, progress: 0 }]);
    try {
      const key = await presignAndUploadEventSubmissionPhoto(asset.uri, asset.mimeType, event.id, (progress) => {
        setPhotos((prev) => prev.map((p) => (p.localId === localId ? { ...p, progress } : p)));
      });
      setPhotos((prev) => prev.map((p) => (p.localId === localId ? { ...p, key, progress: null } : p)));
    } catch (uploadError) {
      setError(uploadError.message || 'Could not upload the photo.');
      setPhotos((prev) => prev.filter((p) => p.localId !== localId));
    }
  };

  const removePhoto = (localId) => setPhotos((prev) => prev.filter((p) => p.localId !== localId));

  const handleSubmit = async () => {
    setError('');
    for (const field of FIELDS) {
      if (!String(form[field.key] || '').trim()) {
        setError(`Please fill in "${field.label}".`);
        return;
      }
    }
    if (photos.some((p) => p.progress !== null)) {
      setError('Please wait for all photos to finish uploading.');
      return;
    }
    if (readyPhotoCount < MIN_PHOTOS) {
      setError(`Please upload at least ${MIN_PHOTOS} photos (added so far: ${readyPhotoCount}).`);
      return;
    }
    setLoading(true);
    const { error: submitError } = await submitEventForm(event.id, {
      ...form,
      photoKeys: photos.filter((p) => p.key).map((p) => p.key),
    });
    setLoading(false);
    if (submitError) {
      setError(submitError.message || 'Could not submit your project.');
      return;
    }
    onSubmitted();
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />

      <KeyboardAvoidingView
        style={styles.centerWrap}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        pointerEvents="box-none"
      >
        <GlassSurface radius={24} style={styles.card} contentStyle={styles.cardContent}>
          <View style={styles.header}>
            <Text style={styles.title} numberOfLines={1}>
              {event.title}
            </Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={20} color={COLORS.textPrimary} />
            </Pressable>
          </View>

          <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {FIELDS.map((field) => (
              <View key={field.key} style={styles.field}>
                <Text style={styles.fieldLabel}>{field.label}</Text>
                <TextInput
                  style={[styles.input, field.multiline && styles.multiline]}
                  multiline={field.multiline}
                  value={form[field.key] ?? ''}
                  onChangeText={update(field.key)}
                  placeholder={field.placeholder}
                  placeholderTextColor={COLORS.grey500}
                />
              </View>
            ))}

            <Text style={styles.fieldLabel}>Photos ({readyPhotoCount}/{MIN_PHOTOS}+)</Text>
            <View style={styles.photoGrid}>
              {photos.map((photo) => (
                <View key={photo.localId} style={styles.photoThumbWrap}>
                  <Image source={{ uri: photo.uri }} style={styles.photoThumb} resizeMode="cover" />
                  {photo.progress !== null && (
                    <View style={styles.photoThumbOverlay}>
                      <CircularProgress progress={photo.progress} size={18} />
                    </View>
                  )}
                  <Pressable style={styles.photoRemoveButton} onPress={() => removePhoto(photo.localId)} hitSlop={6}>
                    <Ionicons name="close-circle" size={18} color={COLORS.grey100} />
                  </Pressable>
                </View>
              ))}
              <Pressable style={styles.addPhotoButton} onPress={handleAddPhoto} disabled={pickingPhoto}>
                {pickingPhoto ? (
                  <ActivityIndicator size="small" color={COLORS.grey300} />
                ) : (
                  <Ionicons name="add" size={22} color={COLORS.grey300} />
                )}
              </Pressable>
            </View>
          </ScrollView>

          <View style={styles.footer}>
            {!!error && <Text style={styles.error}>{error}</Text>}
            <Pressable style={styles.submitButton} onPress={handleSubmit} disabled={loading}>
              <LinearGradient colors={COLORS.indicator} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.submitFill}>
                {loading ? <ActivityIndicator color="#1c1408" /> : <Text style={styles.submitText}>Submit</Text>}
              </LinearGradient>
            </Pressable>
          </View>
        </GlassSurface>
      </KeyboardAvoidingView>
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
  },
  cardContent: {
    padding: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 16,
  },
  title: {
    flex: 1,
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  scroll: {
    maxHeight: 440,
  },
  field: {
    marginBottom: 10,
  },
  fieldLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: COLORS.grey500,
    marginBottom: 6,
  },
  input: {
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: COLORS.glassTop,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  multiline: {
    minHeight: 70,
    textAlignVertical: 'top',
  },
  photoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  photoThumbWrap: {
    width: 64,
    height: 64,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: COLORS.bgElevated2,
  },
  photoThumb: {
    width: '100%',
    height: '100%',
  },
  photoThumbOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoRemoveButton: {
    position: 'absolute',
    top: 2,
    right: 2,
  },
  addPhotoButton: {
    width: 64,
    height: 64,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: COLORS.glassBorder,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    paddingTop: 12,
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: COLORS.grey100,
    marginBottom: 10,
  },
  submitButton: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  submitFill: {
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#1c1408',
  },
});
