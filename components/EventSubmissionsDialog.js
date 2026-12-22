import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import Avatar from './Avatar';
import UserProfileDialog from './UserProfileDialog';
import { COLORS, FONTS } from '../constants/theme';
import { fetchEventSubmissions } from '../lib/events';

function formatSubmittedAt(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString();
}

const PROJECT_DISPLAY_FIELDS = [
  { key: 'projectName', label: 'Project name' },
  { key: 'description', label: 'Description' },
  { key: 'fullName', label: 'Name' },
  { key: 'className', label: 'Class' },
  { key: 'section', label: 'Section' },
  { key: 'school', label: 'School' },
  { key: 'schoolAddress', label: 'School address' },
];

// Mod-only (or cap_tutor for project_display — enforced server-side) for
// custom/quiz/competition/project_display: every submission for an
// event, collapsed by default to just avatar + name, tapping a row
// expands it to show the answers, shaped per event.type. Survey gets its
// own EventSurveyResultsDialog instead — its mod view is aggregated per
// question, not a per-submitter list, so it doesn't fit this model.
export default function EventSubmissionsDialog({ visible, event, onClose }) {
  const [submissions, setSubmissions] = useState([]);
  const [config, setConfig] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [profileId, setProfileId] = useState(null);
  const [expandedIds, setExpandedIds] = useState(() => new Set());
  const [viewerUri, setViewerUri] = useState(null);

  const toggleExpanded = (id) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  useEffect(() => {
    if (!visible || !event) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    setExpandedIds(new Set());
    fetchEventSubmissions(event.id).then(({ submissions: list, config: cfg, error: loadError }) => {
      if (cancelled) return;
      setSubmissions(list);
      setConfig(cfg);
      setError(loadError ? loadError.message || 'Could not load submissions.' : '');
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
              {event.title} — Submissions
            </Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={20} color={COLORS.textPrimary} />
            </Pressable>
          </View>

          {loading && <ActivityIndicator style={styles.loading} color={COLORS.grey300} />}

          {!!error && <Text style={styles.error}>{error}</Text>}

          {!loading && !error && submissions.length === 0 && (
            <Text style={styles.empty}>No one has submitted this yet.</Text>
          )}

          {!loading && submissions.length > 0 && (
            <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
              {submissions.map((s) => {
                const expanded = expandedIds.has(s.id);
                return (
                  <View key={s.id} style={styles.row}>
                    <Pressable style={styles.rowHeader} onPress={() => toggleExpanded(s.id)}>
                      <Pressable onPress={() => setProfileId(s.id)}>
                        <Avatar pfpNumber={s.pfpNumber} pfpUrl={s.pfpUrl} size={40} />
                      </Pressable>
                      <View style={styles.rowText}>
                        <Text style={styles.rowName} numberOfLines={1}>
                          {s.fullName || 'Unnamed user'}
                        </Text>
                        <Text style={styles.rowKind}>Submitted {formatSubmittedAt(s.submittedAt)}</Text>
                      </View>
                      <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={COLORS.grey500} />
                    </Pressable>

                    {expanded && event.type === 'custom' && (
                      <View style={styles.answers}>
                        {event.fields.map((field) => (
                          <View key={field.id} style={styles.answerRow}>
                            <Text style={styles.answerLabel}>{field.label}</Text>
                            <Text style={styles.answerValue}>{s.answers?.[field.id] ?? '—'}</Text>
                          </View>
                        ))}
                      </View>
                    )}

                    {expanded && event.type === 'quiz' && (
                      <View style={styles.answers}>
                        <Text style={styles.scoreText}>
                          Score: {s.score ?? 0} / {s.maxScore ?? 0}
                        </Text>
                        {(config.questions ?? []).map((q) => {
                          const given = s.answers?.[q.id];
                          // Blank: a substring "contains" check, matching
                          // the server's actual grading in
                          // gradeQuizSubmission (aws/lambda/index.mjs) —
                          // "venus is the hottest planet" must show as
                          // correct for a "venus" answer, same as the
                          // score above already counted it.
                          const correct =
                            q.kind === 'choice'
                              ? given === q.correctOptionId
                              : String(given ?? '').trim().toLowerCase().includes(String(q.correctText ?? '').trim().toLowerCase()) &&
                                !!String(q.correctText ?? '').trim();
                          const givenLabel =
                            q.kind === 'choice' ? q.options.find((o) => o.id === given)?.text ?? '—' : given || '—';
                          return (
                            <View key={q.id} style={styles.answerRow}>
                              <View style={styles.quizAnswerHeader}>
                                <Text style={styles.answerLabel}>{q.text}</Text>
                                <Ionicons
                                  name={correct ? 'checkmark-circle' : 'close-circle'}
                                  size={14}
                                  color={COLORS.grey300}
                                />
                              </View>
                              <Text style={styles.answerValue}>{givenLabel}</Text>
                            </View>
                          );
                        })}
                      </View>
                    )}

                    {expanded && event.type === 'competition' && (
                      <View style={styles.answers}>
                        {!!s.answers?.text && <Text style={styles.answerValue}>{s.answers.text}</Text>}
                        {!!s.answers?.photoUrl && (
                          <Pressable onPress={() => setViewerUri(s.answers.photoUrl)}>
                            <Image source={{ uri: s.answers.photoUrl }} style={styles.thumb} resizeMode="cover" />
                          </Pressable>
                        )}
                      </View>
                    )}

                    {expanded && event.type === 'project_display' && (
                      <View style={styles.answers}>
                        {PROJECT_DISPLAY_FIELDS.map((field) => (
                          <View key={field.key} style={styles.answerRow}>
                            <Text style={styles.answerLabel}>{field.label}</Text>
                            <Text style={styles.answerValue}>{s.answers?.[field.key] ?? '—'}</Text>
                          </View>
                        ))}
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.photoRow}>
                          {(s.answers?.photoUrls ?? []).map((url, i) => (
                            <Pressable key={i} onPress={() => setViewerUri(url)}>
                              <Image source={{ uri: url }} style={styles.thumb} resizeMode="cover" />
                            </Pressable>
                          ))}
                        </ScrollView>
                      </View>
                    )}
                  </View>
                );
              })}
            </ScrollView>
          )}
        </GlassSurface>
      </View>

      {/* Nested inside this same Modal, not a separate one — see
          UserProfileDialog's own comment for why. */}
      <UserProfileDialog visible={!!profileId} userId={profileId} onClose={() => setProfileId(null)} />

      <Modal visible={!!viewerUri} transparent animationType="fade" onRequestClose={() => setViewerUri(null)}>
        <Pressable style={styles.viewerBackdrop} onPress={() => setViewerUri(null)}>
          <Image source={{ uri: viewerUri }} style={styles.viewerImage} resizeMode="contain" />
        </Pressable>
      </Modal>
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
  empty: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: COLORS.grey500,
    textAlign: 'center',
    paddingVertical: 20,
  },
  list: {
    maxHeight: 420,
  },
  row: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.glassBorder2,
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 8,
  },
  rowText: {
    flex: 1,
  },
  rowName: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  rowKind: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: COLORS.grey500,
    marginTop: 2,
  },
  answers: {
    gap: 6,
    paddingLeft: 52,
  },
  scoreText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: COLORS.grey100,
    marginBottom: 4,
  },
  answerRow: {
    gap: 1,
  },
  quizAnswerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  answerLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 10,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    color: COLORS.grey500,
  },
  answerValue: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  thumb: {
    width: 72,
    height: 72,
    borderRadius: 10,
    backgroundColor: COLORS.bgElevated2,
    marginTop: 4,
    marginRight: 8,
  },
  photoRow: {
    marginTop: 4,
  },
  viewerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewerImage: {
    width: '100%',
    height: '100%',
  },
});
