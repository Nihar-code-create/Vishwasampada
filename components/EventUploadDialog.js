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
import EventDatePicker from './EventDatePicker';
import EventFormFieldsBuilder from './EventFormFieldsBuilder';
import EventQuizQuestionsBuilder from './EventQuizQuestionsBuilder';
import EventSurveyQuestionsBuilder from './EventSurveyQuestionsBuilder';
import CapsuleToggle from './CapsuleToggle';
import FormattedText from './FormattedText';
import { COLORS, FONTS } from '../constants/theme';
import { COMPETITION_TYPES, DEFAULT_EVENT_BUTTON_LABEL, EVENT_TYPES } from '../constants/events';
import { defaultDeadlineParts } from '../lib/eventDate';
import { toISODate } from '../lib/birthday';
import { createEvent, presignAndUploadEventCover } from '../lib/events';

// Same small inline expand-in-place Dropdown duplicated across the Events
// builders (EventFormFieldsBuilder.js, EventQuizQuestionsBuilder.js, …) —
// none of them are exported from a shared file.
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

function emptyForm() {
  return {
    title: '',
    description: '',
    buttonLabel: '',
    deadlineDate: defaultDeadlineParts(),
    type: 'custom',
    fields: [],
    config: {},
  };
}

async function pickCover() {
  // Imported lazily, same reasoning as elsewhere: this native module only
  // exists once the app has been rebuilt with it included, and a top-level
  // import would crash older builds.
  let ImagePicker;
  try {
    ImagePicker = await import('expo-image-picker');
  } catch {
    return { error: new Error('Event upload needs an app update. Please try again after the app is updated.') };
  }

  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    return { error: new Error('Photo library permission is required to choose a cover.') };
  }
  // allowsEditing + a locked aspect forces the crop tool to only ever hand
  // back a square image — same 1:1-only convention as books/videos/services.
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

export default function EventUploadDialog({ visible, onClose, onUploaded }) {
  const { height: windowHeight } = useWindowDimensions();
  const [form, setForm] = useState(emptyForm());

  const [coverAsset, setCoverAsset] = useState(null);
  const [coverKey, setCoverKey] = useState(null);
  const [coverProgress, setCoverProgress] = useState(null);
  const [pickingCover, setPickingCover] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [confirmExitOpen, setConfirmExitOpen] = useState(false);
  const [typeDropdownOpen, setTypeDropdownOpen] = useState(false);
  const [competitionDropdownOpen, setCompetitionDropdownOpen] = useState(false);

  useEffect(() => {
    if (visible) setForm(emptyForm());
  }, [visible]);

  // Mirrors ServiceUploadDialog: unmount entirely rather than just hiding,
  // so a second Modal never sits alive underneath a visible one.
  if (!visible) return null;

  const reset = () => {
    setForm(emptyForm());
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

  // Switching type clears the other type's data so a stale fields/config
  // from a previous selection never gets submitted alongside the new
  // type. Competition defaults to 'essay' so the dropdown's displayed
  // value always matches what's actually stored in form state.
  const setType = (type) =>
    setForm((f) => ({ ...f, type, fields: [], config: type === 'competition' ? { competitionType: 'essay' } : {} }));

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
      const key = await presignAndUploadEventCover(asset.uri, asset.mimeType, setCoverProgress);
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
    if (form.type === 'custom') {
      if (form.fields.length === 0) {
        setError('Add at least one form field.');
        return;
      }
      if (form.fields.some((f) => !f.label.trim())) {
        setError('Every field needs a label.');
        return;
      }
    } else if (form.type === 'quiz' || form.type === 'survey') {
      if (!form.config.questions || form.config.questions.length === 0) {
        setError('Add at least one question.');
        return;
      }
    } else if (form.type === 'competition') {
      if (!form.config.competitionType) {
        setError('Choose a competition type.');
        return;
      }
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
    const { event, error: uploadError } = await createEvent({
      title,
      description: form.description.trim(),
      deadline: toISODate(form.deadlineDate),
      buttonLabel: form.buttonLabel.trim() || DEFAULT_EVENT_BUTTON_LABEL,
      type: form.type,
      fields: form.type === 'custom' ? form.fields : [],
      config: form.type === 'custom' ? {} : form.config,
      coverKey,
    });
    setLoading(false);

    if (uploadError) {
      setError(uploadError.message || 'Could not create the event.');
      return;
    }

    onUploaded(event);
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
        <GlassSurface radius={24} style={styles.card} contentStyle={styles.cardContent}>
          <View style={styles.header}>
            <Text style={styles.title}>Create an Event</Text>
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
              placeholderTextColor={COLORS.grey500}
              value={form.title}
              onChangeText={update('title')}
            />

            <TextInput
              style={[styles.input, styles.multiline]}
              placeholder="Description"
              placeholderTextColor={COLORS.grey500}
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

            <Text style={styles.sectionLabel}>Event Type</Text>
            <View style={styles.typeDropdownWrap}>
              <Dropdown
                options={EVENT_TYPES}
                value={form.type}
                onChange={setType}
                open={typeDropdownOpen}
                onOpenChange={setTypeDropdownOpen}
              />
            </View>

            <Text style={styles.sectionLabel}>Deadline</Text>
            <View style={styles.datePickerWrap}>
              <EventDatePicker
                day={form.deadlineDate.day}
                month={form.deadlineDate.month}
                year={form.deadlineDate.year}
                onChange={update('deadlineDate')}
              />
            </View>

            <TextInput
              style={styles.input}
              placeholder={`Button label (e.g. ${DEFAULT_EVENT_BUTTON_LABEL})`}
              placeholderTextColor={COLORS.grey500}
              value={form.buttonLabel}
              onChangeText={update('buttonLabel')}
            />

            {form.type === 'custom' && (
              <EventFormFieldsBuilder fields={form.fields} onChange={update('fields')} />
            )}
            {form.type === 'quiz' && (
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
                    value={!!form.config.showResults}
                    onValueChange={(showResults) => update('config')({ ...form.config, showResults })}
                  />
                </View>
                <EventQuizQuestionsBuilder
                  questions={form.config.questions ?? []}
                  onChange={(questions) => update('config')({ ...form.config, questions })}
                />
              </>
            )}
            {form.type === 'survey' && (
              <EventSurveyQuestionsBuilder
                questions={form.config.questions ?? []}
                onChange={(questions) => update('config')({ questions })}
              />
            )}
            {form.type === 'competition' && (
              <View style={styles.competitionWrap}>
                <Text style={styles.sectionLabel}>Competition Type</Text>
                <Dropdown
                  options={COMPETITION_TYPES}
                  value={form.config.competitionType}
                  onChange={(competitionType) => update('config')({ competitionType })}
                  open={competitionDropdownOpen}
                  onOpenChange={setCompetitionDropdownOpen}
                />
              </View>
            )}
            {form.type === 'project_display' && (
              <Text style={styles.staticExplainer}>
                Fixed submission form: project name, 4+ photos, description, and the submitter's name/class/section/school/address — collected automatically.
              </Text>
            )}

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
                    <Ionicons name="checkmark-circle" size={14} color={COLORS.grey700} />
                  </View>
                )}
              </View>
              <Text style={styles.coverPickerText} numberOfLines={1}>
                {coverAsset ? 'Cover selected — tap to change' : 'Choose cover (1:1 ratio)'}
              </Text>
            </Pressable>

            {/* Inside the ScrollView, not a sibling after it — a long
                quiz builder (many questions) can push this past the
                card's own maxHeight:'85%', and since the outer
                GlassSurface clips overflow, anything outside the
                scrollable area (like this footer previously was) gets
                cut off instead of staying reachable by scrolling. */}
            <View style={styles.footer}>
              {!!error && <Text style={styles.error}>{error}</Text>}

              <Pressable style={styles.submitButton} onPress={handleSubmit} disabled={loading}>
                <LinearGradient
                  colors={COLORS.indicator}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.submitFill}
                >
                  {loading ? <ActivityIndicator color="#1c1408" /> : <Text style={styles.submitText}>Create</Text>}
                </LinearGradient>
              </Pressable>
            </View>
          </ScrollView>
        </GlassSurface>
      </KeyboardAvoidingView>

      <ConfirmDialog
        visible={confirmExitOpen}
        title="Discard this event?"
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
    marginBottom: 4,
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
  coverThumbBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    backgroundColor: '#ffffff',
    borderRadius: 8,
  },
  coverPickerText: {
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
