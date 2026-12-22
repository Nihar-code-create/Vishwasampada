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

// Same uncropped picker as Gallery's pickImages — no allowsEditing/aspect,
// the one deliberate exception to this app's usual 1:1-crop convention,
// since judging a photography/drawing entry needs its true proportions.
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

export default function EventCompetitionDialog({ visible, event, onClose, onSubmitted }) {
  const [text, setText] = useState('');
  const [photoAsset, setPhotoAsset] = useState(null);
  const [photoKey, setPhotoKey] = useState(null);
  const [photoProgress, setPhotoProgress] = useState(null);
  const [pickingPhoto, setPickingPhoto] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (visible) {
      setText('');
      setPhotoAsset(null);
      setPhotoKey(null);
      setPhotoProgress(null);
      setError('');
    }
  }, [visible, event]);

  if (!visible || !event) return null;

  const competitionType = event.config?.competitionType;
  const isPhoto = competitionType === 'photography' || competitionType === 'drawing';

  const handlePickPhoto = async () => {
    setError('');
    setPickingPhoto(true);
    const { asset, error: pickError } = await pickPhoto();
    setPickingPhoto(false);
    if (pickError) {
      setError(pickError.message);
      return;
    }
    if (!asset) return;

    setPhotoAsset(asset);
    setPhotoKey(null);
    setPhotoProgress(0);
    try {
      const key = await presignAndUploadEventSubmissionPhoto(asset.uri, asset.mimeType, event.id, setPhotoProgress);
      setPhotoKey(key);
    } catch (uploadError) {
      setError(uploadError.message || 'Could not upload the photo.');
      setPhotoAsset(null);
    } finally {
      setPhotoProgress(null);
    }
  };

  const handleSubmit = async () => {
    setError('');
    let answers;
    if (isPhoto) {
      if (photoProgress !== null) {
        setError('Please wait for the photo to finish uploading.');
        return;
      }
      if (!photoKey) {
        setError('Please upload your entry photo.');
        return;
      }
      answers = { photoKey };
    } else {
      if (!text.trim()) {
        setError('Please write your essay entry.');
        return;
      }
      answers = { text: text.trim() };
    }
    setLoading(true);
    const { error: submitError } = await submitEventForm(event.id, answers);
    setLoading(false);
    if (submitError) {
      setError(submitError.message || 'Could not submit your entry.');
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
            {isPhoto ? (
              <Pressable style={styles.photoPicker} onPress={handlePickPhoto} disabled={pickingPhoto || photoProgress !== null}>
                {photoAsset ? (
                  <Image source={{ uri: photoAsset.uri }} style={styles.photoPreview} resizeMode="contain" />
                ) : (
                  <View style={styles.photoPlaceholder}>
                    <Ionicons name="image-outline" size={28} color={COLORS.grey500} />
                    <Text style={styles.photoPlaceholderText}>Tap to choose a photo</Text>
                  </View>
                )}
                {(photoProgress !== null || pickingPhoto) && (
                  <View style={styles.photoOverlay}>
                    {photoProgress !== null ? (
                      <CircularProgress progress={photoProgress} size={28} />
                    ) : (
                      <ActivityIndicator color={COLORS.grey100} />
                    )}
                  </View>
                )}
                {photoAsset && photoKey && photoProgress === null && !pickingPhoto && (
                  <View style={styles.photoBadge}>
                    <Ionicons name="checkmark-circle" size={18} color={COLORS.grey700} />
                  </View>
                )}
              </Pressable>
            ) : (
              <TextInput
                style={styles.textArea}
                multiline
                value={text}
                onChangeText={setText}
                placeholder="Write your essay entry"
                placeholderTextColor={COLORS.grey500}
              />
            )}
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
    maxHeight: 400,
  },
  textArea: {
    minHeight: 160,
    borderRadius: 12,
    backgroundColor: COLORS.glassTop,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: FONTS.regular,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textPrimary,
    textAlignVertical: 'top',
  },
  photoPicker: {
    minHeight: 220,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: COLORS.glassBorder2,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: COLORS.glassTop,
  },
  photoPreview: {
    width: '100%',
    height: 220,
  },
  photoPlaceholder: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 30,
  },
  photoPlaceholderText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.grey500,
  },
  photoOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoBadge: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    backgroundColor: '#ffffff',
    borderRadius: 10,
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
