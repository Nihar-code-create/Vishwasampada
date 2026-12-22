import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import EventCard from './EventCard';
import EventUploadDialog from './EventUploadDialog';
import EventEditDialog from './EventEditDialog';
import EventDetailDialog from './EventDetailDialog';
import EventSubmissionsDialog from './EventSubmissionsDialog';
import EventSurveyResultsDialog from './EventSurveyResultsDialog';
import EventRunDialog from './EventRunDialog';
import EventLeaderboardDialog from './EventLeaderboardDialog';
import EventMyResultDialog from './EventMyResultDialog';
import { COLORS, FONTS } from '../constants/theme';
import { normalizeRole } from '../constants/roles';
import { useAuth } from '../contexts/AuthContext';
import { fetchEvents, fetchPublicEvents, setEventLeaderboardPublished } from '../lib/events';

export default function EventsPage() {
  const { user, isAdmin, profile } = useAuth();
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [editingEvent, setEditingEvent] = useState(null);
  const [submissionsFor, setSubmissionsFor] = useState(null);
  const [surveyResultsFor, setSurveyResultsFor] = useState(null);
  const [runningEvent, setRunningEvent] = useState(null);
  const [leaderboardFor, setLeaderboardFor] = useState(null);
  const [myResultFor, setMyResultFor] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    (user ? fetchEvents() : fetchPublicEvents()).then(({ events: list, error: loadError }) => {
      if (cancelled) return;
      setEvents(list);
      setError(loadError ? loadError.message || 'Could not load events.' : '');
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const selectedEvent = events.find((e) => e.id === selectedId) ?? null;

  // Mods can always view submissions; project_display is the one type
  // cap_tutor-role (non-mod) users can view too.
  const canViewSubmissionsFor = (event) =>
    isAdmin || (event.type === 'project_display' && normalizeRole(profile?.role) === 'cap_tutor');

  const handleEdit = (event) => {
    setSelectedId(null);
    setEditingEvent(event);
  };
  const handleViewSubmissions = (event) => {
    setSelectedId(null);
    if (event.type === 'survey') setSurveyResultsFor(event);
    else setSubmissionsFor(event);
  };
  const handleRunEvent = (event) => {
    setSelectedId(null);
    setRunningEvent(event);
  };
  const handleViewLeaderboard = (event) => {
    setSelectedId(null);
    setLeaderboardFor(event);
  };
  const handleViewMyResult = (event) => {
    setSelectedId(null);
    setMyResultFor(event);
  };
  // Keeps the detail dialog open (unlike the handlers above) so the mod
  // sees the button's label flip from Publish to Unpublish in place.
  const handleTogglePublishLeaderboard = async (event) => {
    const { leaderboardPublished, error: toggleError } = await setEventLeaderboardPublished(
      event.id,
      !event.leaderboardPublished
    );
    if (toggleError) return;
    setEvents((prev) => prev.map((e) => (e.id === event.id ? { ...e, leaderboardPublished } : e)));
  };
  const handleSaved = (updated) => {
    setEvents((prev) => prev.map((e) => (e.id === updated.id ? { ...e, ...updated } : e)));
  };
  const handleDeleted = (id) => {
    setEvents((prev) => prev.filter((e) => e.id !== id));
  };
  // Flips hasSubmitted in place — no refetch needed, and it's what makes
  // the detail dialog's button immediately show "Submitted" and disable.
  const handleSubmitted = (id) => {
    setEvents((prev) => prev.map((e) => (e.id === id ? { ...e, hasSubmitted: true } : e)));
  };

  return (
    <View style={styles.container}>
      {isAdmin && (
        <Pressable style={styles.uploadButton} onPress={() => setUploadOpen(true)}>
          <Ionicons name="add-circle-outline" size={18} color={COLORS.textOnDark} />
          <Text style={styles.uploadButtonText}>Create Event</Text>
        </Pressable>
      )}

      {!!error && <Text style={styles.error}>{error}</Text>}
      {loading && <ActivityIndicator style={styles.loading} color={COLORS.grey300} />}

      {!loading && events.length === 0 && <Text style={styles.empty}>No events yet.</Text>}

      <View style={styles.list}>
        {events.map((event) => (
          <EventCard key={event.id} event={event} onOpen={() => setSelectedId(event.id)} />
        ))}
      </View>

      <EventUploadDialog
        visible={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={(event) => setEvents((prev) => [event, ...prev])}
      />

      <EventDetailDialog
        event={selectedEvent}
        isAdmin={isAdmin}
        canViewSubmissions={selectedEvent ? canViewSubmissionsFor(selectedEvent) : false}
        onClose={() => setSelectedId(null)}
        onEdit={handleEdit}
        onViewSubmissions={handleViewSubmissions}
        onRunEvent={handleRunEvent}
        onViewLeaderboard={handleViewLeaderboard}
        onTogglePublishLeaderboard={handleTogglePublishLeaderboard}
        onViewMyResult={handleViewMyResult}
        onSubmitted={handleSubmitted}
      />

      <EventEditDialog
        visible={!!editingEvent}
        event={editingEvent}
        onClose={() => setEditingEvent(null)}
        onSaved={handleSaved}
        onDeleted={handleDeleted}
      />

      <EventSubmissionsDialog
        visible={!!submissionsFor}
        event={submissionsFor}
        onClose={() => setSubmissionsFor(null)}
      />

      <EventSurveyResultsDialog
        visible={!!surveyResultsFor}
        event={surveyResultsFor}
        onClose={() => setSurveyResultsFor(null)}
      />

      <EventRunDialog
        visible={!!runningEvent}
        event={runningEvent}
        onClose={() => setRunningEvent(null)}
      />

      <EventLeaderboardDialog
        visible={!!leaderboardFor}
        event={leaderboardFor}
        onClose={() => setLeaderboardFor(null)}
      />

      <EventMyResultDialog
        visible={!!myResultFor}
        event={myResultFor}
        onClose={() => setMyResultFor(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
  },
  uploadButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 46,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: COLORS.glassBorder,
    borderStyle: 'dashed',
  },
  uploadButtonText: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: COLORS.textOnDark,
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: COLORS.grey100,
  },
  loading: {
    marginTop: 20,
  },
  empty: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: COLORS.grey500,
  },
  list: {
    gap: 12,
  },
});
