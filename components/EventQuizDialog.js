import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import ConfirmDialog from './ConfirmDialog';
import { COLORS, FONTS } from '../constants/theme';
import { submitEventForm } from '../lib/events';

// One question at a time, a visible countdown, no going back. Timing out
// or tapping Next locks the current answer in and advances; the last
// question submits instead of advancing. No correctness/score is ever
// shown here — only a mod viewing EventSubmissionsDialog sees that.
export default function EventQuizDialog({ visible, event, onClose, onSubmitted }) {
  const questions = event?.config?.questions ?? [];
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState({});
  const [current, setCurrent] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [confirmExitOpen, setConfirmExitOpen] = useState(false);
  // Only ever gets set if the mod turned "Show Results" on for this quiz
  // — the server omits score/maxScore from the submit response entirely
  // otherwise, so this just stays null and the dialog closes straight to
  // onSubmitted(), same as before this feature existed.
  const [result, setResult] = useState(null);
  const advancingRef = useRef(false);
  // The authoritative countdown value, decremented directly by the
  // interval below — `secondsLeft` (state) exists only to paint the
  // number on screen. Keeping the real value in a ref avoids ever
  // calling setSecondsLeft(...) again from *inside* another
  // setSecondsLeft(...) updater's own callback (advance() used to do
  // exactly that) — a re-entrant update on the same piece of state that
  // could let the displayed countdown and the actual question index
  // drift out of sync, and once they drift, every later question's timer
  // is wrong too, which is what made it look like it "kept skipping
  // without waiting."
  const secondsLeftRef = useRef(0);

  useEffect(() => {
    if (!visible) return;
    setIndex(0);
    setAnswers({});
    setCurrent('');
    setError('');
    setResult(null);
    const initial = questions[0]?.timeLimitSeconds ?? 0;
    secondsLeftRef.current = initial;
    setSecondsLeft(initial);
    advancingRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, event]);

  const question = questions[index];
  const isLast = index === questions.length - 1;

  // advanceRef always holds the latest `advance` closure (reassigned every
  // render, not inside an effect) so the interval below never calls a
  // stale version capturing an old `current`/`answers`/`index`.
  const advanceRef = useRef(null);
  advanceRef.current = advance;

  useEffect(() => {
    if (!visible || loading || !question) return undefined;
    const interval = setInterval(() => {
      secondsLeftRef.current -= 1;
      if (secondsLeftRef.current <= 0) {
        secondsLeftRef.current = 0;
        setSecondsLeft(0);
        clearInterval(interval);
        advanceRef.current();
      } else {
        setSecondsLeft(secondsLeftRef.current);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [visible, index, loading, question]);

  if (!visible || !event) return null;

  async function advance() {
    if (advancingRef.current) return;
    advancingRef.current = true;
    const nextAnswers = { ...answers, [question.id]: current };

    if (!isLast) {
      const nextLimit = questions[index + 1]?.timeLimitSeconds ?? 0;
      secondsLeftRef.current = nextLimit;
      setAnswers(nextAnswers);
      setCurrent('');
      setSecondsLeft(nextLimit);
      setIndex((i) => i + 1);
      advancingRef.current = false;
      return;
    }

    setLoading(true);
    const { score, maxScore, error: submitError } = await submitEventForm(event.id, nextAnswers);
    setLoading(false);
    advancingRef.current = false;
    if (submitError) {
      setError(submitError.message || 'Could not submit the quiz.');
      return;
    }
    if (score !== undefined && score !== null) {
      setResult({ score, maxScore });
      return;
    }
    onSubmitted();
  }

  const handleDone = () => {
    setResult(null);
    onSubmitted();
  };

  const requestClose = () => setConfirmExitOpen(true);
  const confirmExit = () => {
    setConfirmExitOpen(false);
    onClose();
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={requestClose}>
      <Pressable style={styles.backdrop} onPress={requestClose} />

      <View style={styles.centerWrap} pointerEvents="box-none">
        <GlassSurface radius={24} style={styles.card} contentStyle={styles.cardContent}>
          {result ? (
            <View style={styles.resultWrap}>
              <Ionicons name="ribbon-outline" size={40} color={COLORS.grey100} />
              <Text style={styles.resultTitle}>Quiz complete</Text>
              <Text style={styles.resultScore}>
                You scored {result.score} / {result.maxScore}
              </Text>
              <Pressable style={[styles.submitButton, styles.resultDoneButton]} onPress={handleDone}>
                <LinearGradient colors={COLORS.indicator} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.submitFill}>
                  <Text style={styles.submitText}>Done</Text>
                </LinearGradient>
              </Pressable>
            </View>
          ) : (
            <>
              <View style={styles.header}>
                <Text style={styles.progress}>
                  Question {index + 1} of {questions.length}
                </Text>
                <Text style={styles.timer}>{Math.max(secondsLeft, 0)}s</Text>
              </View>

              <Text style={styles.questionText}>{question?.text}</Text>

              {question?.kind === 'choice' ? (
                <View style={styles.optionsWrap}>
                  {question.options.map((option) => (
                    <Pressable
                      key={option.id}
                      style={[styles.optionRow, current === option.id && styles.optionRowSelected]}
                      onPress={() => setCurrent(option.id)}
                    >
                      <Text style={styles.optionText}>{option.text}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : (
                <TextInput
                  style={styles.input}
                  value={current}
                  onChangeText={setCurrent}
                  placeholder="Your answer"
                  placeholderTextColor={COLORS.grey500}
                />
              )}

              <View style={styles.footer}>
                {!!error && <Text style={styles.error}>{error}</Text>}
                <Pressable style={styles.submitButton} onPress={advance} disabled={loading}>
                  <LinearGradient colors={COLORS.indicator} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.submitFill}>
                    {loading ? (
                      <ActivityIndicator color="#1c1408" />
                    ) : (
                      <Text style={styles.submitText}>{isLast ? 'Submit' : 'Next'}</Text>
                    )}
                  </LinearGradient>
                </Pressable>
              </View>
            </>
          )}
        </GlassSurface>
      </View>

      <ConfirmDialog
        visible={confirmExitOpen}
        title="Leave the quiz?"
        message="Your progress will be lost."
        confirmLabel="Leave"
        cancelLabel="Keep going"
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
    marginBottom: 14,
  },
  progress: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: COLORS.grey500,
  },
  timer: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    color: COLORS.grey300,
  },
  questionText: {
    fontFamily: FONTS.bold,
    fontSize: 17,
    color: COLORS.textPrimary,
    marginBottom: 16,
  },
  optionsWrap: {
    gap: 8,
  },
  optionRow: {
    borderRadius: 12,
    backgroundColor: COLORS.glassTop,
    borderWidth: 1,
    borderColor: COLORS.glassBorder2,
    paddingVertical: 12,
    paddingHorizontal: 14,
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
    marginTop: 18,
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
  resultWrap: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 14,
  },
  resultTitle: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  resultScore: {
    fontFamily: FONTS.semiBold,
    fontSize: 15,
    color: COLORS.grey300,
    marginBottom: 10,
  },
  resultDoneButton: {
    alignSelf: 'stretch',
  },
});
