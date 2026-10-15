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
  useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import ConfirmDialog from './ConfirmDialog';
import CircularProgress from './CircularProgress';
import ServiceFormFields from './ServiceFormFields';
import FormattedText from './FormattedText';
import { COLORS, FONTS } from '../constants/theme';
import { createService, presignAndUploadServiceCover } from '../lib/services';

function emptyForm(serviceType) {
  return { title: '', description: '', serviceType, buttonType: 'request', actionUrl: '' };
}

async function pickCover() {
  // Imported lazily, same reasoning as elsewhere: this native module only
  // exists once the app has been rebuilt with it included, and a top-level
  // import would crash older builds.
  let ImagePicker;
  try {
    ImagePicker = await import('expo-image-picker');
  } catch {
    return { error: new Error('Service upload needs an app update. Please try again after the app is updated.') };
  }

  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    return { error: new Error('Photo library permission is required to choose a cover.') };
  }
  // allowsEditing + a locked aspect forces the crop tool to only ever hand
  // back a square image — same 1:1-only convention as books/videos.
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.7,
  });
  if (result.canceled || !result.assets?.[0]) return { asset: null, error: null };
  const asset = result.assets[0];
  return { asset: { uri: asset.uri, mimeType: asset.mimeType || 'image/jpeg' }, error: null };
}

// `initialServiceType` is set by which of the two "Create Service" buttons
// on ServicesPage (Live Service section vs Available Service section) the
// mod tapped — pre-selects the Service Type dropdown, which they can still
// change before publishing.
export default function ServiceUploadDialog({ visible, initialServiceType, onClose, onUploaded }) {
  const { height: windowHeight } = useWindowDimensions();
  const [form, setForm] = useState(emptyForm(initialServiceType));

  const [coverAsset, setCoverAsset] = useState(null);
  const [coverKey, setCoverKey] = useState(null);
  const [coverProgress, setCoverProgress] = useState(null);
  const [pickingCover, setPickingCover] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [confirmExitOpen, setConfirmExitOpen] = useState(false);

  useEffect(() => {
    if (visible) setForm(emptyForm(initialServiceType));
  }, [visible, initialServiceType]);

  // Mirrors AuthModal/BookUploadDialog: unmount entirely rather than just
  // hiding, so a second Modal never sits alive underneath a visible one.
  if (!visible) return null;

  const reset = () => {
    setForm(emptyForm(initialServiceType));
    setCoverAsset(null);
    setCoverKey(null);
    setCoverProgress(null);
    setError('');
  };

  const requestClose = () => {
    if (loading) return;
    setConfirmExitOpen(true);
  };

  const confirmExit = () => {
    setConfirmExitOpen(false);
    reset();
    onClose();
  };

  const update = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  const handlePickCover = async () => {
    setError('');
    setPickingCover(true);
    const { asset, error: pickError } = await pickCover();
    setPickingCover(false);
    if (pickError) {
      setError(pickError.message);
      return;
    }
    if (!asset) return;

    setCoverAsset(asset);
    setCoverKey(null);
    setCoverProgress(0);
    try {
      const key = await presignAndUploadServiceCover(asset.uri, asset.mimeType, setCoverProgress);
      setCoverKey(key);
    } catch (uploadError) {
      setError(uploadError.message || 'Could not upload the cover.');
      setCoverAsset(null);
    } finally {
      setCoverProgress(null);
    }
  };

  const handleSubmit = async () => {
    setError('');

    const title = form.title.trim();
    if (!title) {
      setError('Please enter a title.');
      return;
    }
    const actionUrl = form.actionUrl.trim();
    if (form.buttonType !== 'request' && !actionUrl) {
      setError(form.buttonType === 'register' ? 'Please paste a Google Form link.' : 'Please paste a WhatsApp group invite link.');
      return;
    }
    if (coverProgress !== null) {
      setError('Please wait for the cover to finish uploading.');
      return;
    }
    if (!coverKey) {
      setError('Please choose a cover image.');
      return;
    }

    setLoading(true);
    const { service, error: uploadError } = await createService({
      title,
      description: form.description.trim(),
      serviceType: form.serviceType,
      buttonType: form.buttonType,
      actionUrl,
      coverKey,
    });
    setLoading(false);

    if (uploadError) {
      setError(uploadError.message || 'Could not create the service.');
      return;
    }

    onUploaded(service);
    reset();
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={requestClose}>
      <Pressable style={styles.backdrop} onPress={requestClose} />

      <KeyboardAvoidingView
        style={styles.centerWrap}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        pointerEvents="box-none"
      >
        <GlassSurface
          radius={24}
          intensity={100}
          overlayOpacity={1}
          style={styles.card}
          contentStyle={styles.cardContent}
        >
          <View style={styles.header}>
            <Text style={styles.title}>Create a Service</Text>
            <Pressable onPress={requestClose} hitSlop={10}>
              <Ionicons name="close" size={20} color={COLORS.textPrimary} />
            </Pressable>
          </View>

          <ScrollView
            style={{ maxHeight: Math.round(windowHeight * 0.55) }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <TextInput
              style={styles.input}
              placeholder="Title"
              placeholderTextColor="rgba(0,0,0,0.4)"
              value={form.title}
              onChangeText={update('title')}
            />

            <TextInput
              style={[styles.input, styles.multiline]}
              placeholder="Description"
              placeholderTextColor="rgba(0,0,0,0.4)"
              multiline
              value={form.description}
              onChangeText={update('description')}
            />
            <Text style={styles.formatHint}>*bold*  -italic-  *-bold italic-*  _underline_</Text>

            {!!form.description.trim() && (
              <View style={styles.previewBox}>
                <Text style={styles.previewLabel}>Preview</Text>
                <FormattedText text={form.description} style={styles.previewText} />
              </View>
            )}

            <ServiceFormFields
              serviceType={form.serviceType}
              buttonType={form.buttonType}
              actionUrl={form.actionUrl}
              onServiceTypeChange={update('serviceType')}
              onButtonTypeChange={update('buttonType')}
              onActionUrlChange={update('actionUrl')}
            />

            <Pressable style={styles.coverPicker} onPress={handlePickCover} disabled={pickingCover || coverProgress !== null}>
              <View style={styles.coverThumb}>
                {coverAsset && <Image source={{ uri: coverAsset.uri }} style={styles.coverThumbImage} />}
                {(coverProgress !== null || pickingCover || !coverAsset) && (
                  <View style={styles.coverThumbOverlay}>
                    {coverProgress !== null ? (
                      <CircularProgress progress={coverProgress} size={20} />
                    ) : pickingCover ? (
                      <ActivityIndicator size="small" color="rgba(0,0,0,0.6)" />
                    ) : (
                      <Ionicons name="image-outline" size={18} color="rgba(0,0,0,0.6)" />
                    )}
                  </View>
                )}
                {coverAsset && coverKey && coverProgress === null && !pickingCover && (
                  <View style={styles.coverThumbBadge}>
                    <Ionicons name="checkmark-circle" size={14} color="#16a34a" />
                  </View>
                )}
              </View>
              <Text style={styles.pdfPickerText} numberOfLines={1}>
                {coverAsset ? 'Cover selected — tap to change' : 'Choose cover (1:1 ratio)'}
              </Text>
            </Pressable>
          </ScrollView>

          <View style={styles.footer}>
            {!!error && <Text style={styles.error}>{error}</Text>}

            <Pressable style={styles.submitButton} onPress={handleSubmit} disabled={loading}>
              <LinearGradient
                colors={COLORS.indicator}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.submitFill}
              >
                {loading ? (
                  <ActivityIndicator color="#1c1408" />
                ) : (
                  <Text style={styles.submitText}>Create</Text>
                )}
              </LinearGradient>
            </Pressable>
          </View>
        </GlassSurface>
      </KeyboardAvoidingView>

      <ConfirmDialog
        visible={confirmExitOpen}
        title="Discard this service?"
        message="Your entered details and any uploaded files will be lost."
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        onCancel={() => setConfirmExitOpen(false)}
        onConfirm={confirmExit}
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  title: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  input: {
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.06)',
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.textPrimary,
    marginBottom: 10,
  },
  multiline: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  formatHint: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: 'rgba(0,0,0,0.4)',
    marginBottom: 10,
  },
  previewBox: {
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.1)',
    padding: 12,
    marginBottom: 10,
  },
  previewLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 10,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: 'rgba(0,0,0,0.4)',
    marginBottom: 6,
  },
  previewText: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textPrimary,
  },
  coverPicker: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.15)',
    borderStyle: 'dashed',
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 4,
  },
  coverThumb: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: 'rgba(0,0,0,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  coverThumbImage: {
    ...StyleSheet.absoluteFillObject,
  },
  coverThumbOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255,255,255,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverThumbBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    backgroundColor: '#ffffff',
    borderRadius: 8,
  },
  pdfPickerText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: 'rgba(0,0,0,0.6)',
  },
  footer: {
    paddingTop: 12,
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#b91c1c',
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
