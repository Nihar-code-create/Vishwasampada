import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';
import { fetchMyEventResult } from '../lib/events';

// The participant's own detailed breakdown — only reachable via a
// button EventDetailDialog shows once they've submitted a quiz whose mod
// turned "Show Results" on (see events.config.showResults). Per
// question: their given answer, whether it was correct, and (if wrong)
// what the correct one was — the same depth EventSubmissionsDialog's
// quiz branch gives a mod, just scoped to this one person by the server.
export default function EventMyResultDialog({ visible, event, onClose }) {
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible || !event) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    fetchMyEventResult(event.id).then((data) => {
      if (cancelled) return;
      setResult(data.error ? null : data);
      setError(data.error ? data.error.message || 'Could not load your results.' : '');
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [visible, event]);

  if (!visible || !event) return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />

      <View style={styles.centerWrap} pointerEvents="box-none">
        <GlassSurface radius={24} style={styles.card} contentStyle={styles.cardContent}>
          <View style={styles.header}>
            <Text style={styles.title} numberOfLines={1}>
              My Results
            </Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={20} color={COLORS.textPrimary} />
            </Pressable>
          </View>

          {loading && <ActivityIndicator style={styles.loading} color={COLORS.grey300} />}
          {!!error && <Text style={styles.error}>{error}</Text>}

          {!loading && !error && result && (
            <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
              <Text style={styles.scoreText}>
                Score: {result.score ?? 0} / {result.maxScore ?? 0}
              </Text>
              {(result.questions ?? []).map((q) => {
                const given = result.answers?.[q.id];
                const correct =
                  q.kind === 'choice'
                    ? given === q.correctOptionId
                    : String(given ?? '').trim().toLowerCase().includes(String(q.correctText ?? '').trim().toLowerCase()) &&
                      !!String(q.correctText ?? '').trim();
                const givenLabel = q.kind === 'choice' ? q.options.find((o) => o.id === given)?.text ?? '—' : given || '—';
                const correctLabel =
                  q.kind === 'choice' ? q.options.find((o) => o.id === q.correctOptionId)?.text ?? '—' : q.correctText ?? '—';
                return (
                  <View key={q.id} style={styles.questionCard}>
                    <View style={styles.questionHeader}>
                      <Text style={styles.questionText}>{q.text}</Text>
                      <Ionicons
                        name={correct ? 'checkmark-circle' : 'close-circle'}
                        size={16}
                        color={COLORS.grey300}
                      />
                    </View>
                    <Text style={styles.answerLabel}>Your answer</Text>
                    <Text style={styles.answerValue}>{givenLabel}</Text>
                    {!correct && (
                      <>
                        <Text style={styles.answerLabel}>Correct answer</Text>
                        <Text style={styles.answerValue}>{correctLabel}</Text>
                      </>
                    )}
                  </View>
                );
              })}
            </ScrollView>
          )}
        </GlassSurface>
      </View>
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
    maxWidth: 400,
    maxHeight: '80%',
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
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  loading: {
    marginTop: 20,
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: COLORS.grey100,
  },
  list: {
    maxHeight: 460,
  },
  scoreText: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    color: COLORS.grey100,
    marginBottom: 14,
  },
  questionCard: {
    borderRadius: 14,
    backgroundColor: COLORS.glassTop,
    borderWidth: 1,
    borderColor: COLORS.glassBorder2,
    padding: 12,
    marginBottom: 10,
    gap: 2,
  },
  questionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  questionText: {
    flex: 1,
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  answerLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 10,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    color: COLORS.grey500,
    marginTop: 4,
  },
  answerValue: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: COLORS.grey300,
  },
});
