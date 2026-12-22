import { useEffect, useState } from 'react';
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

// A normal scrollable form over event.config.questions — unlike the quiz,
// no timer, no auto-advance, no correct answer. single/multi render as
// selectable/checkbox rows, blank a TextInput.
export default function EventSurveyDialog({ visible, event, onClose, onSubmitted }) {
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

  const questions = event.config?.questions ?? [];

  const selectSingle = (questionId, optionId) => setAnswers((a) => ({ ...a, [questionId]: optionId }));
  const toggleMulti = (questionId, optionId) =>
    setAnswers((a) => {
      const current = Array.isArray(a[questionId]) ? a[questionId] : [];
      const next = current.includes(optionId) ? current.filter((id) => id !== optionId) : [...current, optionId];
      return { ...a, [questionId]: next };
    });
  const setBlank = (questionId) => (text) => setAnswers((a) => ({ ...a, [questionId]: text }));

  const handleSubmit = async () => {
    setError('');
    for (const q of questions) {
      const value = answers[q.id];
      if (q.kind === 'multi') {
        if (!Array.isArray(value) || value.length === 0) {
          setError(`Please answer "${q.text}".`);
          return;
        }
      } else if (q.kind === 'single') {
        if (!value) {
          setError(`Please answer "${q.text}".`);
          return;
        }
      } else if (!String(value ?? '').trim()) {
        setError(`Please answer "${q.text}".`);
        return;
      }
    }
    setLoading(true);
    const { error: submitError } = await submitEventForm(event.id, answers);
    setLoading(false);
    if (submitError) {
      setError(submitError.message || 'Could not submit the survey.');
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
            {questions.map((q) => (
              <View key={q.id} style={styles.field}>
                <Text style={styles.fieldLabel}>{q.text}</Text>
                {q.kind === 'single' &&
                  q.options.map((opt) => (
                    <Pressable
                      key={opt.id}
                      style={[styles.optionRow, answers[q.id] === opt.id && styles.optionRowSelected]}
                      onPress={() => selectSingle(q.id, opt.id)}
                    >
                      <Text style={styles.optionText}>{opt.text}</Text>
                    </Pressable>
                  ))}
                {q.kind === 'multi' &&
                  q.options.map((opt) => {
                    const selected = Array.isArray(answers[q.id]) && answers[q.id].includes(opt.id);
                    return (
                      <Pressable key={opt.id} style={styles.checkboxRow} onPress={() => toggleMulti(q.id, opt.id)}>
                        <Ionicons
                          name={selected ? 'checkbox' : 'square-outline'}
                          size={18}
                          color={COLORS.grey300}
                        />
                        <Text style={styles.optionText}>{opt.text}</Text>
                      </Pressable>
                    );
                  })}
                {q.kind === 'blank' && (
                  <TextInput
                    style={styles.input}
                    value={answers[q.id] ?? ''}
                    onChangeText={setBlank(q.id)}
                    placeholder="Your answer"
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
    marginBottom: 14,
  },
  fieldLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: COLORS.textPrimary,
    marginBottom: 8,
  },
  optionRow: {
    borderRadius: 12,
    backgroundColor: COLORS.glassTop,
    borderWidth: 1,
    borderColor: COLORS.glassBorder2,
    paddingVertical: 11,
    paddingHorizontal: 14,
    marginBottom: 6,
  },
  optionRowSelected: {
    backgroundColor: COLORS.bgElevated2,
    borderColor: COLORS.glassHighlight,
  },
  optionText: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
  },
  input: {
    height: 46,
    borderRadius: 12,
    backgroundColor: COLORS.glassTop,
    paddingHorizontal: 14,
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.textPrimary,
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
