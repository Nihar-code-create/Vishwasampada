import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import FadingCoverImage from './FadingCoverImage';
import FormattedText from './FormattedText';
import EventFormDialog from './EventFormDialog';
import EventQuizDialog from './EventQuizDialog';
import EventSurveyDialog from './EventSurveyDialog';
import EventCompetitionDialog from './EventCompetitionDialog';
import EventProjectDisplayDialog from './EventProjectDisplayDialog';
import AuthModal from './AuthModal';
import { COLORS, FONTS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';

function formatDeadline(value) {
  if (!value) return '—';
  const d = new Date(`${value}T00:00:00`);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
}

const FORM_DIALOGS = {
  custom: EventFormDialog,
  quiz: EventQuizDialog,
  survey: EventSurveyDialog,
  competition: EventCompetitionDialog,
  project_display: EventProjectDisplayDialog,
};

// Mirrors ServiceDetailDialog: a cover, title, description, then the
// action button. The pencil (edit) + megaphone (Run Event) icons are
// strictly isAdmin-gated; the people (view submissions) icon is gated
// separately by canViewSubmissions, since project_display also lets
// cap_tutor-role users view it. The end-user form dialog is switched on
// event.type — custom still goes to the original, untouched
// EventFormDialog.
export default function EventDetailDialog({
  event,
  isAdmin,
  canViewSubmissions,
  onClose,
  onEdit,
  onViewSubmissions,
  onRunEvent,
  onViewLeaderboard,
  onTogglePublishLeaderboard,
  onViewMyResult,
  onSubmitted,
}) {
  const { user } = useAuth();
  const { height: windowHeight } = useWindowDimensions();
  const [formOpen, setFormOpen] = useState(false);
  const [togglingLeaderboard, setTogglingLeaderboard] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);

  if (!event) return null;

  const isQuiz = event.type === 'quiz';

  const handleToggleLeaderboard = async () => {
    setTogglingLeaderboard(true);
    await onTogglePublishLeaderboard(event);
    setTogglingLeaderboard(false);
  };

  const disabled = event.isClosed || event.hasSubmitted;
  let label = event.buttonLabel;
  if (event.hasSubmitted) label = 'Submitted';
  else if (event.isClosed) label = 'Closed';

  const FormDialog = FORM_DIALOGS[event.type] ?? EventFormDialog;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />

      <View style={styles.centerWrap} pointerEvents="box-none">
        <GlassSurface radius={24} style={styles.card} contentStyle={styles.cardContent}>
          <Pressable style={styles.closeButton} onPress={onClose} hitSlop={10}>
            <Ionicons name="close" size={20} color={COLORS.textPrimary} />
          </Pressable>

          {isAdmin && (
            <View style={styles.adminActions}>
              <Pressable style={styles.adminActionButton} onPress={() => onEdit(event)} hitSlop={8}>
                <Ionicons name="pencil-outline" size={16} color={COLORS.grey300} />
              </Pressable>
              <Pressable style={styles.adminActionButton} onPress={() => onRunEvent(event)} hitSlop={8}>
                <Ionicons name="megaphone-outline" size={16} color={COLORS.grey300} />
              </Pressable>
            </View>
          )}

          {canViewSubmissions && (
            // Sits below the pencil/megaphone row when both are visible
            // (isAdmin), or takes that same top-left slot on its own when
            // it's the only icon a cap_tutor-role (non-admin) viewer sees.
            <View style={[styles.adminActions, isAdmin && styles.viewSubmissionsActionsBelow]}>
              <Pressable style={styles.adminActionButton} onPress={() => onViewSubmissions(event)} hitSlop={8}>
                <Ionicons name="people-outline" size={16} color={COLORS.grey300} />
              </Pressable>
            </View>
          )}

          <ScrollView style={{ maxHeight: Math.round(windowHeight * 0.6) }} showsVerticalScrollIndicator={false}>
            <FadingCoverImage uri={event.coverUrl} style={styles.cover} imageStyle={styles.coverImage} />

            {isQuiz && isAdmin && (
              <Pressable style={styles.leaderboardToggle} onPress={handleToggleLeaderboard} disabled={togglingLeaderboard}>
                <Ionicons name="trophy-outline" size={16} color={COLORS.grey300} />
                <Text style={styles.leaderboardToggleText}>
                  {event.leaderboardPublished ? 'Unpublish Leaderboard' : 'Publish Leaderboard'}
                </Text>
              </Pressable>
            )}

            {isQuiz && event.leaderboardPublished && (
              <Pressable
                style={styles.leaderboardButton}
                onPress={() => (user ? onViewLeaderboard(event) : setAuthOpen(true))}
              >
                <Ionicons name="trophy-outline" size={16} color={COLORS.grey100} />
                <Text style={styles.leaderboardButtonText}>Leaderboard</Text>
              </Pressable>
            )}

            {isQuiz && event.hasSubmitted && event.config?.showResults && (
              <Pressable style={styles.leaderboardButton} onPress={() => onViewMyResult(event)}>
                <Ionicons name="bar-chart-outline" size={16} color={COLORS.grey100} />
                <Text style={styles.leaderboardButtonText}>See My Results</Text>
              </Pressable>
            )}

            <Pressable
              style={[styles.actionButton, disabled && styles.actionButtonDisabled]}
              onPress={() => {
                if (disabled) return;
                if (!user) {
                  setAuthOpen(true);
                  return;
                }
                setFormOpen(true);
              }}
              disabled={disabled}
            >
              <Text style={[styles.actionButtonText, disabled && styles.actionButtonTextDisabled]}>{label}</Text>
            </Pressable>

            <Text style={styles.title}>{event.title}</Text>

            <Text style={styles.deadline}>Deadline: {formatDeadline(event.deadline)}</Text>

            {!!event.description && <FormattedText text={event.description} style={styles.description} />}

            {isAdmin && (
              <View style={styles.metaRow}>
                <Text style={styles.meta}>{event.submissionCount} submitted</Text>
              </View>
            )}
          </ScrollView>
        </GlassSurface>
      </View>

      <FormDialog
        visible={formOpen}
        event={event}
        onClose={() => setFormOpen(false)}
        onSubmitted={() => {
          setFormOpen(false);
          onSubmitted(event.id);
        }}
      />

      <AuthModal visible={authOpen} onClose={() => setAuthOpen(false)} />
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
  closeButton: {
    position: 'absolute',
    top: 12,
    right: 12,
    zIndex: 1,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.glassTop,
  },
  adminActions: {
    position: 'absolute',
    top: 12,
    left: 12,
    zIndex: 1,
    flexDirection: 'row',
    gap: 8,
  },
  viewSubmissionsActionsBelow: {
    top: 52,
  },
  adminActionButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.glassTop,
  },
  cover: {
    width: 140,
    height: 140,
    borderRadius: 16,
    alignSelf: 'center',
    marginBottom: 16,
    backgroundColor: COLORS.bgElevated2,
  },
  coverImage: {
    borderRadius: 16,
  },
  leaderboardToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    borderStyle: 'dashed',
    marginBottom: 10,
  },
  leaderboardToggleText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: COLORS.grey300,
  },
  leaderboardButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 42,
    borderRadius: 13,
    backgroundColor: COLORS.glassTop,
    borderWidth: 1,
    borderColor: COLORS.glassBorder2,
    marginBottom: 10,
  },
  leaderboardButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: COLORS.grey100,
  },
  title: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  deadline: {
    marginTop: 6,
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: COLORS.grey500,
    textAlign: 'center',
  },
  description: {
    marginTop: 14,
    fontFamily: FONTS.regular,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.grey300,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 12,
    marginTop: 14,
  },
  meta: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: COLORS.grey500,
  },
  actionButton: {
    marginBottom: 16,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.textAccent,
  },
  actionButtonDisabled: {
    backgroundColor: COLORS.glassTop,
    opacity: 0.6,
  },
  actionButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#1c1408',
  },
  actionButtonTextDisabled: {
    color: COLORS.grey300,
  },
});
