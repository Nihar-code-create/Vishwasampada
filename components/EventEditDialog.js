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
import EventDatePicker from './EventDatePicker';
import EventFormFieldsBuilder from './EventFormFieldsBuilder';
import EventQuizQuestionsBuilder from './EventQuizQuestionsBuilder';
import EventSurveyQuestionsBuilder from './EventSurveyQuestionsBuilder';
import CapsuleToggle from './CapsuleToggle';
import FormattedText from './FormattedText';
import { COLORS, FONTS } from '../constants/theme';
import { COMPETITION_TYPES, DEFAULT_EVENT_BUTTON_LABEL, EVENT_TYPES } from '../constants/events';
import { defaultDeadlineParts } from '../lib/eventDate';
import { fromISODate, toISODate } from '../lib/birthday';
import { deleteEvent, presignAndUploadEventCover, updateEvent } from '../lib/events';

// Same small inline expand-in-place Dropdown duplicated across the Events
// builders — none of them are exported from a shared file.
function Dropdown({ options, value, onChange, open, onOpenChange }) {
  const current = options.find((o) => o.key === value) ?? options[0];
  return (
    <View style={styles.dropdownWrap}>
      <Pressable style={styles.dropdown} onPress={() => onOpenChange(!open)}>
        <Text style={styles.dropdownText} numberOfLines={1}>
          {current.label}
        </Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={COLORS.grey500} />
      </Pressable>
      {open && (
        <View style={styles.dropdownPanel}>
          {options.map((opt) => (
            <Pressable
              key={opt.key}
              style={styles.dropdownRow}
              onPress={() => {
                onChange(opt.key);
                onOpenChange(false);
              }}
            >
              <Text style={styles.dropdownRowText}>{opt.label}</Text>
              {opt.key === value && <Ionicons name="checkmark" size={16} color={COLORS.grey100} />}
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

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

// Metadata edit (title/description/deadline/buttonLabel/fields/cover),
// plus delete folded in here rather than a separate dialog — mirrors
// ServiceEditDialog exactly.
export default function EventEditDialog({ visible, event, onClose, onSaved, onDeleted }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [buttonLabel, setButtonLabel] = useState('');
  const [deadlineDate, setDeadlineDate] = useState(defaultDeadlineParts());
  const [type, setTypeRaw] = useState('custom');
  const [fields, setFields] = useState([]);
  const [config, setConfig] = useState({});
  const [typeDropdownOpen, setTypeDropdownOpen] = useState(false);
  const [competitionDropdownOpen, setCompetitionDropdownOpen] = useState(false);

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
    if (visible && event) {
      setTitle(event.title ?? '');
      setDescription(event.description ?? '');
      setButtonLabel(event.buttonLabel ?? '');
      setDeadlineDate(fromISODate(event.deadline) ?? defaultDeadlineParts());
      setTypeRaw(event.type ?? 'custom');
      setFields(event.fields ?? []);
      setConfig(event.config ?? {});
      setCoverPreview(event.coverUrl ?? null);
      setCoverKey(null);
      setCoverProgress(null);
      setError('');
      setConfirmDeleteOpen(false);
      setDeleteError('');
    }
  }, [visible, event]);

  if (!visible || !event) return null;

  // Switching type clears the other type's data, same reasoning as
  // EventUploadDialog's setType.
  const setType = (nextType) => {
    setTypeRaw(nextType);
    setFields([]);
    setConfig(nextType === 'competition' ? { competitionType: 'essay' } : {});
  };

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
      const key = await presignAndUploadEventCover(asset.uri, asset.mimeType, setCoverProgress);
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
    if (type === 'custom') {
      if (fields.length === 0) {
        setError('Add at least one form field.');
        return;
      }
      if (fields.some((f) => !f.label.trim())) {
        setError('Every field needs a label.');
        return;
      }
    } else if (type === 'quiz' || type === 'survey') {
      if (!config.questions || config.questions.length === 0) {
        setError('Add at least one question.');
        return;
      }
    } else if (type === 'competition') {
      if (!config.competitionType) {
        setError('Choose a competition type.');
        return;
      }
    }
    if (coverProgress !== null) {
      setError('Please wait for the cover to finish uploading.');
      return;
    }

    setSaving(true);
    const { event: updated, error: saveError } = await updateEvent(event.id, {
      title: trimmedTitle,
      description: description.trim(),
      deadline: toISODate(deadlineDate),
      buttonLabel: buttonLabel.trim() || DEFAULT_EVENT_BUTTON_LABEL,
      type,
      fields: type === 'custom' ? fields : [],
      config: type === 'custom' ? {} : config,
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
    const { error: deleteErr } = await deleteEvent(event.id);
    setDeleting(false);

    if (deleteErr) {
      setDeleteError(deleteErr.message || 'Could not delete this event.');
      return;
    }
    onDeleted(event.id);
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
          <GlassSurface radius={24} style={styles.card} contentStyle={styles.cardContent}>
            <View style={styles.header}>
              <Text style={styles.title}>Edit Event</Text>
              <Pressable onPress={onClose} hitSlop={10}>
                <Ionicons name="close" size={20} color={COLORS.textPrimary} />
              </Pressable>
            </View>

            <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <TextInput
                style={styles.input}
                placeholder="Title"
                placeholderTextColor={COLORS.grey500}
                value={title}
                onChangeText={setTitle}
              />

              <TextInput
                style={[styles.input, styles.multiline]}
                placeholder="Description"
                placeholderTextColor={COLORS.grey500}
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

              <Text style={styles.sectionLabel}>Event Type</Text>
              <View style={styles.typeDropdownWrap}>
                <Dropdown
                  options={EVENT_TYPES}
                  value={type}
                  onChange={setType}
                  open={typeDropdownOpen}
                  onOpenChange={setTypeDropdownOpen}
                />
              </View>

              <Text style={styles.sectionLabel}>Deadline</Text>
              <View style={styles.datePickerWrap}>
                <EventDatePicker
                  day={deadlineDate.day}
                  month={deadlineDate.month}
                  year={deadlineDate.year}
                  onChange={setDeadlineDate}
                />
              </View>

              <TextInput
                style={styles.input}
                placeholder={`Button label (e.g. ${DEFAULT_EVENT_BUTTON_LABEL})`}
                placeholderTextColor={COLORS.grey500}
                value={buttonLabel}
                onChangeText={setButtonLabel}
              />

              {type === 'custom' && <EventFormFieldsBuilder fields={fields} onChange={setFields} />}
              {type === 'quiz' && (
                <>
                  <View style={styles.showResultsRow}>
                    <View style={styles.showResultsTextWrap}>
                      <Text style={styles.showResultsLabel}>Show Results</Text>
                      <Text style={styles.showResultsHint}>
                        Let participants see their own score right after finishing — otherwise only a
                        published leaderboard reveals it.
                      </Text>
                    </View>
                    <CapsuleToggle
                      value={!!config.showResults}
                      onValueChange={(showResults) => setConfig({ ...config, showResults })}
                    />
                  </View>
                  <EventQuizQuestionsBuilder
                    questions={config.questions ?? []}
                    onChange={(questions) => setConfig({ ...config, questions })}
                  />
                </>
              )}
              {type === 'survey' && (
                <EventSurveyQuestionsBuilder
                  questions={config.questions ?? []}
                  onChange={(questions) => setConfig({ questions })}
                />
              )}
              {type === 'competition' && (
                <View style={styles.competitionWrap}>
                  <Text style={styles.sectionLabel}>Competition Type</Text>
                  <Dropdown
                    options={COMPETITION_TYPES}
                    value={config.competitionType}
                    onChange={(competitionType) => setConfig({ competitionType })}
                    open={competitionDropdownOpen}
                    onOpenChange={setCompetitionDropdownOpen}
                  />
                </View>
              )}
              {type === 'project_display' && (
                <Text style={styles.staticExplainer}>
                  Fixed submission form: project name, 4+ photos, description, and the submitter's name/class/section/school/address — collected automatically.
                </Text>
              )}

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

              {/* Inside the ScrollView, not a sibling after it — a long
                  quiz builder (many questions) can push this past the
                  card's own maxHeight:'85%', and since the outer
                  GlassSurface clips overflow, anything outside the
                  scrollable area (like this footer previously was) gets
                  cut off instead of staying reachable by scrolling. */}
              <View style={styles.footer}>
                {!!error && <Text style={styles.error}>{error}</Text>}

                <Pressable style={styles.saveButton} onPress={handleSave} disabled={saving}>
                  <LinearGradient colors={COLORS.indicator} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.saveFill}>
                    {saving ? <ActivityIndicator color="#1c1408" /> : <Text style={styles.saveText}>Save Changes</Text>}
                  </LinearGradient>
                </Pressable>

                <View style={styles.dangerZone}>
                  {!confirmDeleteOpen ? (
                    <Pressable onPress={() => setConfirmDeleteOpen(true)}>
                      <Text style={styles.deleteLink}>Delete Event</Text>
                    </Pressable>
                  ) : (
                    <View style={styles.dangerPanel}>
                      <Text style={styles.dangerText}>Delete this event? This removes it for everyone.</Text>
                      {!!deleteError && <Text style={styles.error}>{deleteError}</Text>}
                      <View style={styles.dangerActions}>
                        <Pressable style={styles.cancelButton} onPress={() => setConfirmDeleteOpen(false)} disabled={deleting}>
                          <Text style={styles.cancelButtonText}>Cancel</Text>
                        </Pressable>
                        <Pressable style={[styles.deleteButton, styles.dangerFlex]} onPress={handleDelete} disabled={deleting}>
                          {deleting ? <ActivityIndicator color="#fff" /> : <Text style={styles.deleteButtonText}>Yes, Delete</Text>}
                        </Pressable>
                      </View>
                    </View>
                  )}
                </View>
              </View>
            </ScrollView>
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
  },
  cardContent: {
    padding: 20,
  },
  scroll: {
    maxHeight: 460,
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
    backgroundColor: COLORS.glassTop,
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
    color: COLORS.grey500,
    marginBottom: 10,
  },
  previewBox: {
    borderRadius: 12,
    backgroundColor: COLORS.glassTop,
    borderWidth: 1,
    borderColor: COLORS.glassBorder2,
    padding: 12,
    marginBottom: 10,
  },
  previewLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 10,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: COLORS.grey500,
    marginBottom: 6,
  },
  previewText: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textPrimary,
  },
  sectionLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: COLORS.grey500,
    marginBottom: 6,
  },
  datePickerWrap: {
    marginBottom: 14,
  },
  typeDropdownWrap: {
    marginBottom: 14,
  },
  competitionWrap: {
    marginBottom: 10,
  },
  showResultsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.glassBorder2,
    backgroundColor: COLORS.glassTop,
    padding: 12,
    marginBottom: 10,
  },
  showResultsTextWrap: {
    flex: 1,
  },
  showResultsLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: COLORS.textPrimary,
    marginBottom: 2,
  },
  showResultsHint: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    lineHeight: 15,
    color: COLORS.grey500,
  },
  staticExplainer: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    lineHeight: 18,
    color: COLORS.grey500,
    marginBottom: 10,
  },
  dropdownWrap: {
    position: 'relative',
  },
  dropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 46,
    borderRadius: 12,
    backgroundColor: COLORS.glassTop,
    paddingHorizontal: 14,
  },
  dropdownText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  dropdownPanel: {
    marginTop: 6,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated2,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: COLORS.glassBorder2,
  },
  dropdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.glassBorder2,
  },
  dropdownRowText: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  coverPicker: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: COLORS.glassBorder2,
    borderStyle: 'dashed',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  coverThumb: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: COLORS.glassTop,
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
    color: COLORS.grey300,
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
    borderTopColor: COLORS.glassBorder2,
    alignItems: 'center',
  },
  deleteLink: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: COLORS.grey100,
  },
  dangerPanel: {
    width: '100%',
    gap: 4,
  },
  dangerText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.grey100,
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
    backgroundColor: COLORS.glassTop,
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
