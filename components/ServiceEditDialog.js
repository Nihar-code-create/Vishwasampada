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
import ServiceFormFields from './ServiceFormFields';
import FormattedText from './FormattedText';
import { COLORS, FONTS } from '../constants/theme';
import { deleteService, presignAndUploadServiceCover, updateService } from '../lib/services';

async function pickCoverAsset() {
  let ImagePicker;
  try {
    ImagePicker = await import('expo-image-picker');
  } catch {
    return { error: new Error('Upload needs an app update. Please try again after the app is updated.') };
  }
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    return { error: new Error('Photo library permission is required to choose a cover.') };
  }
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

// Metadata edit (title/description/serviceType/buttonType/actionUrl/cover),
// plus delete — mirrors BookEditDialog, with the delete action folded in
// here (rather than a separate icon on the detail dialog) per how this
// feature was specified.
export default function ServiceEditDialog({ visible, service, onClose, onSaved, onDeleted }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [serviceType, setServiceType] = useState('live');
  const [buttonType, setButtonType] = useState('request');
  const [actionUrl, setActionUrl] = useState('');

  const [coverPreview, setCoverPreview] = useState(null);
  const [coverKey, setCoverKey] = useState(null);
  const [coverProgress, setCoverProgress] = useState(null);
  const [pickingCover, setPickingCover] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  useEffect(() => {
    if (visible && service) {
      setTitle(service.title ?? '');
      setDescription(service.description ?? '');
      setServiceType(service.serviceType ?? 'live');
      setButtonType(service.buttonType ?? 'request');
      setActionUrl(service.actionUrl ?? '');
      setCoverPreview(service.coverUrl ?? null);
      setCoverKey(null);
      setCoverProgress(null);
      setError('');
      setConfirmDeleteOpen(false);
      setDeleteError('');
    }
  }, [visible, service]);

  if (!visible || !service) return null;

  const handlePickCover = async () => {
    setError('');
    setPickingCover(true);
    const { asset, error: pickError } = await pickCoverAsset();
    setPickingCover(false);
    if (pickError) {
      setError(pickError.message);
      return;
    }
    if (!asset) return;

    setCoverPreview(asset.uri);
    setCoverKey(null);
    setCoverProgress(0);
    try {
      const key = await presignAndUploadServiceCover(asset.uri, asset.mimeType, setCoverProgress);
      setCoverKey(key);
    } catch (uploadError) {
      setError(uploadError.message || 'Could not upload the cover.');
    } finally {
      setCoverProgress(null);
    }
  };

  const handleSave = async () => {
    setError('');
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('Please enter a title.');
      return;
    }
    const trimmedActionUrl = actionUrl.trim();
    if (buttonType !== 'request' && !trimmedActionUrl) {
      setError(buttonType === 'register' ? 'Please paste a Google Form link.' : 'Please paste a WhatsApp group invite link.');
      return;
    }
    if (coverProgress !== null) {
      setError('Please wait for the cover to finish uploading.');
      return;
    }

    setSaving(true);
    const { service: updated, error: saveError } = await updateService(service.id, {
      title: trimmedTitle,
      description: description.trim(),
      serviceType,
      buttonType,
      actionUrl: trimmedActionUrl,
      coverKey: coverKey ?? undefined,
    });
    setSaving(false);

    if (saveError) {
      setError(saveError.message || 'Could not save changes.');
      return;
    }

    onSaved(updated);
    onClose();
  };

  const handleDelete = async () => {
    setDeleteError('');
    setDeleting(true);
    const { error: deleteErr } = await deleteService(service.id);
    setDeleting(false);

    if (deleteErr) {
      setDeleteError(deleteErr.message || 'Could not delete this service.');
      return;
    }
    onDeleted(service.id);
    onClose();
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalRoot}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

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
              <Text style={styles.title}>Edit Service</Text>
              <Pressable onPress={onClose} hitSlop={10}>
                <Ionicons name="close" size={20} color={COLORS.textPrimary} />
              </Pressable>
            </View>

            <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <TextInput
                style={styles.input}
                placeholder="Title"
                placeholderTextColor="rgba(0,0,0,0.4)"
                value={title}
                onChangeText={setTitle}
              />

              <TextInput
                style={[styles.input, styles.multiline]}
                placeholder="Description"
                placeholderTextColor="rgba(0,0,0,0.4)"
                multiline
                value={description}
                onChangeText={setDescription}
              />
              <Text style={styles.formatHint}>*bold*  -italic-  *-bold italic-*  _underline_</Text>

              {!!description.trim() && (
                <View style={styles.previewBox}>
                  <Text style={styles.previewLabel}>Preview</Text>
                  <FormattedText text={description} style={styles.previewText} />
                </View>
              )}

              <ServiceFormFields
                serviceType={serviceType}
                buttonType={buttonType}
                actionUrl={actionUrl}
                onServiceTypeChange={setServiceType}
                onButtonTypeChange={setButtonType}
                onActionUrlChange={setActionUrl}
              />

              <Pressable style={styles.coverPicker} onPress={handlePickCover} disabled={pickingCover || coverProgress !== null}>
                <View style={styles.coverThumb}>
                  {coverPreview && <Image source={{ uri: coverPreview }} style={styles.coverThumbImage} />}
                  {(coverProgress !== null || pickingCover) && (
                    <View style={styles.coverThumbOverlay}>
                      {coverProgress !== null ? (
                        <CircularProgress progress={coverProgress} size={20} />
                      ) : (
                        <ActivityIndicator size="small" color="rgba(0,0,0,0.6)" />
                      )}
                    </View>
                  )}
                </View>
                <Text style={styles.pickerText}>Tap to change cover</Text>
              </Pressable>
            </ScrollView>

            <View style={styles.footer}>
              {!!error && <Text style={styles.error}>{error}</Text>}

              <Pressable style={styles.saveButton} onPress={handleSave} disabled={saving}>
                <LinearGradient
                  colors={COLORS.indicator}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.saveFill}
                >
                  {saving ? <ActivityIndicator color="#1c1408" /> : <Text style={styles.saveText}>Save Changes</Text>}
                </LinearGradient>
              </Pressable>

              <View style={styles.dangerZone}>
                {!confirmDeleteOpen ? (
                  <Pressable onPress={() => setConfirmDeleteOpen(true)}>
                    <Text style={styles.deleteLink}>Delete Service</Text>
                  </Pressable>
                ) : (
                  <View style={styles.dangerPanel}>
                    <Text style={styles.dangerText}>Delete this service? This removes it for everyone.</Text>
                    {!!deleteError && <Text style={styles.error}>{deleteError}</Text>}
                    <View style={styles.dangerActions}>
                      <Pressable
                        style={styles.cancelButton}
                        onPress={() => setConfirmDeleteOpen(false)}
                        disabled={deleting}
                      >
                        <Text style={styles.cancelButtonText}>Cancel</Text>
                      </Pressable>
                      <Pressable style={[styles.deleteButton, styles.dangerFlex]} onPress={handleDelete} disabled={deleting}>
                        {deleting ? (
                          <ActivityIndicator color="#fff" />
                        ) : (
                          <Text style={styles.deleteButtonText}>Yes, Delete</Text>
                        )}
                      </Pressable>
                    </View>
                  </View>
                )}
              </View>
            </View>
          </GlassSurface>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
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
  scroll: {
    maxHeight: 420,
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
  pickerText: {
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
  saveButton: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  saveFill: {
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#1c1408',
  },
  dangerZone: {
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0,0,0,0.08)',
    alignItems: 'center',
  },
  deleteLink: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#dc2626',
  },
  dangerPanel: {
    width: '100%',
    gap: 4,
  },
  dangerText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#b91c1c',
    marginBottom: 12,
  },
  dangerActions: {
    flexDirection: 'row',
    gap: 10,
  },
  dangerFlex: {
    flex: 1,
  },
  cancelButton: {
    flex: 1,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
  cancelButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  deleteButton: {
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    backgroundColor: '#dc2626',
  },
  deleteButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#fff',
  },
});
