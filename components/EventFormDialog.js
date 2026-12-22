import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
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
import { COLORS, FONTS } from '../constants/theme';
import { submitEventForm } from '../lib/events';
import { searchSchools } from '../lib/schools';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SCHOOL_SEARCH_DEBOUNCE_MS = 300;

// A plain text answer with school-name suggestions underneath — same
// type-ahead search as SchoolPicker.js, but kept to a plain string
// in/out (no {id,name,area,city} selection object) since every other
// field here just stores a trimmed string answer. Picking a suggestion
// fills the text; the mod's requirement that users can still type a
// school that isn't in the list "just works" since the text itself is
// always the answer, whether it came from a tap or free typing.
function SchoolAnswerField({ value, onChangeText, placeholderTextColor }) {
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const debounceRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const q = value.trim();
    if (!q) {
      setResults([]);
      setLoading(false);
      return undefined;
    }
    setLoading(true);
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      const { schools } = await searchSchools(q);
      setResults(schools);
      setLoading(false);
    }, SCHOOL_SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(debounceRef.current);
  }, [value, open]);

  return (
    <View>
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={(text) => {
          onChangeText(text);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder="Start typing your school name"
        placeholderTextColor={placeholderTextColor}
      />
      {open && value.trim().length > 0 && (
        <View style={styles.schoolPanel}>
          {loading && <ActivityIndicator style={styles.schoolLoading} color={COLORS.grey300} />}
          {!loading &&
            results.map((school) => (
              <Pressable
                key={school.id}
                style={styles.schoolRow}
                onPress={() => {
                  onChangeText(school.name);
                  setOpen(false);
                }}
              >
                <Text style={styles.schoolRowName} numberOfLines={1}>
                  {school.name}
                </Text>
                {!!school.area && (
                  <Text style={styles.schoolRowArea} numberOfLines={1}>
                    {school.area}
                  </Text>
                )}
              </Pressable>
            ))}
          {!loading && results.length === 0 && (
            <Text style={styles.schoolEmpty}>No matches — you can still type your school's name above.</Text>
          )}
        </View>
      )}
    </View>
  );
}

// The end-user form, built dynamically from event.fields — one TextInput
// per field, matched to its type. One-time only: the caller
// (EventDetailDialog) never reopens this once hasSubmitted is true.
export default function EventFormDialog({ visible, event, onClose, onSubmitted }) {
  const [answers, setAnswers] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (visible) {
      setAnswers({});
      setError('');
    }
  }, [visible, event]);

  if (!visible || !event) return null;

  const update = (fieldId) => (value) => setAnswers((a) => ({ ...a, [fieldId]: value }));

  const handleSubmit = async () => {
    setError('');
    for (const field of event.fields) {
      const value = String(answers[field.id] ?? '').trim();
      if (!value) {
        setError(`Please answer "${field.label}".`);
        return;
      }
      if (field.type === 'number' && !Number.isFinite(Number(value))) {
        setError(`"${field.label}" must be a number.`);
        return;
      }
      if (field.type === 'email' && !EMAIL_RE.test(value)) {
        setError(`"${field.label}" must be a valid email address.`);
        return;
      }
    }
    setLoading(true);
    const { error: submitError } = await submitEventForm(event.id, answers);
    setLoading(false);
    if (submitError) {
      setError(submitError.message || 'Could not submit the form.');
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
            {event.fields.map((field) => (
              <View key={field.id} style={styles.field}>
                <Text style={styles.fieldLabel}>{field.label}</Text>
                {field.type === 'school' ? (
                  <SchoolAnswerField
                    value={answers[field.id] ?? ''}
                    onChangeText={update(field.id)}
                    placeholderTextColor={COLORS.grey500}
                  />
                ) : (
                  <TextInput
                    style={[styles.input, field.type === 'paragraph' && styles.multiline]}
                    value={answers[field.id] ?? ''}
                    onChangeText={update(field.id)}
                    multiline={field.type === 'paragraph'}
                    keyboardType={field.type === 'number' ? 'numeric' : field.type === 'email' ? 'email-address' : 'default'}
                    autoCapitalize={field.type === 'email' ? 'none' : 'sentences'}
                    placeholderTextColor={COLORS.grey500}
                  />
                )}
              </View>
            ))}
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
    minHeight: 80,
    textAlignVertical: 'top',
  },
  schoolPanel: {
    marginTop: 4,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated2,
    borderWidth: 1,
    borderColor: COLORS.glassBorder2,
    overflow: 'hidden',
    maxHeight: 200,
  },
  schoolLoading: {
    marginVertical: 10,
  },
  schoolRow: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.glassBorder2,
  },
  schoolRowName: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  schoolRowArea: {
    marginTop: 2,
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: COLORS.grey500,
  },
  schoolEmpty: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    textAlign: 'center',
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: COLORS.grey500,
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
