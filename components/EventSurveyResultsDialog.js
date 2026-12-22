import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';
import { fetchEventSurveyResults } from '../lib/events';

// Mod-only: one block per question. single/multi render a bar per option
// (same plain-Views + LinearGradient pattern as ScreenTimeDialog.js's
// WeeklyGraph — a COLORS.glassTop track, a COLORS.indicator gradient fill
// sized by width %). blank questions have nothing to count, so they just
// list the raw free-text answers. A separate dialog from
// EventSubmissionsDialog since this is aggregated-per-question, not a
// per-submitter list.
export default function EventSurveyResultsDialog({ visible, event, onClose }) {
  const [results, setResults] = useState([]);
  const [respondentCount, setRespondentCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible || !event) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    fetchEventSurveyResults(event.id).then(({ results: list, respondentCount: count, error: loadError }) => {
      if (cancelled) return;
      setResults(list);
      setRespondentCount(count);
      setError(loadError ? loadError.message || 'Could not load results.' : '');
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
              {event.title} — Results
            </Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={20} color={COLORS.textPrimary} />
            </Pressable>
          </View>

          {loading && <ActivityIndicator style={styles.loading} color={COLORS.grey300} />}
          {!!error && <Text style={styles.error}>{error}</Text>}

          {!loading && !error && (
            <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
              <Text style={styles.respondentCount}>{respondentCount} responses</Text>
              {results.map((q) => (
                <View key={q.id} style={styles.questionCard}>
                  <Text style={styles.questionText}>{q.text}</Text>
                  {q.kind === 'blank' ? (
                    q.texts.length === 0 ? (
                      <Text style={styles.empty}>No answers yet.</Text>
                    ) : (
                      q.texts.map((t, i) => (
                        <Text key={i} style={styles.blankAnswer}>
                          • {t}
                        </Text>
                      ))
                    )
                  ) : (
                    q.options.map((opt) => {
                      const maxCount = Math.max(1, ...q.options.map((o) => o.count));
                      const pct = Math.max(4, Math.round((opt.count / maxCount) * 100));
                      return (
                        <View key={opt.id} style={styles.chartRow}>
                          <Text style={styles.chartRowLabel} numberOfLines={1}>
                            {opt.text}
                          </Text>
                          <View style={styles.chartRowTrack}>
                            <LinearGradient
                              colors={COLORS.indicator}
                              start={{ x: 0, y: 0 }}
                              end={{ x: 1, y: 0 }}
                              style={[styles.chartRowFill, { width: `${pct}%` }]}
                            />
                          </View>
                          <Text style={styles.chartRowValue}>{opt.count}</Text>
                        </View>
                      );
                    })
                  )}
                </View>
              ))}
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
  respondentCount: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: COLORS.grey500,
    marginBottom: 12,
  },
  questionCard: {
    borderRadius: 14,
    backgroundColor: COLORS.glassTop,
    borderWidth: 1,
    borderColor: COLORS.glassBorder2,
    padding: 14,
    marginBottom: 12,
  },
  questionText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: COLORS.textPrimary,
    marginBottom: 10,
  },
  empty: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: COLORS.grey500,
  },
  blankAnswer: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: COLORS.grey300,
    marginBottom: 4,
  },
  chartRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  chartRowLabel: {
    width: 80,
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: COLORS.grey500,
  },
  chartRowTrack: {
    flex: 1,
    height: 14,
    borderRadius: 7,
    backgroundColor: COLORS.bgElevated2,
    overflow: 'hidden',
    marginHorizontal: 8,
  },
  chartRowFill: {
    height: '100%',
    borderRadius: 7,
  },
  chartRowValue: {
    width: 30,
    textAlign: 'right',
    fontFamily: FONTS.semiBold,
    fontSize: 10,
    color: COLORS.textPrimary,
  },
});
