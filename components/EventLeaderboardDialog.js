import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import Avatar from './Avatar';
import { COLORS, FONTS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';
import { fetchEventLeaderboard } from '../lib/events';

// Visible to anyone once a mod has published it (or to a mod any time,
// previewing before publishing) — ranked by score desc, tie-broken by
// who submitted first, exactly as the server already sorted it. The
// viewer's own row is highlighted so they can spot their rank at a
// glance in a long list, rather than having to scan every name.
export default function EventLeaderboardDialog({ visible, event, onClose }) {
  const { user } = useAuth();
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible || !event) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    fetchEventLeaderboard(event.id).then(({ entries: list, error: loadError }) => {
      if (cancelled) return;
      setEntries(list);
      setError(loadError ? loadError.message || 'Could not load the leaderboard.' : '');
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
              {event.title} — Leaderboard
            </Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={20} color={COLORS.textPrimary} />
            </Pressable>
          </View>

          {loading && <ActivityIndicator style={styles.loading} color={COLORS.grey300} />}
          {!!error && <Text style={styles.error}>{error}</Text>}

          {!loading && !error && entries.length === 0 && (
            <Text style={styles.empty}>No one has taken this quiz yet.</Text>
          )}

          {!loading && entries.length > 0 && (
            <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
              {entries.map((entry) => {
                const isMe = !!user && entry.id === user.id;
                return (
                  <View key={entry.id} style={[styles.row, isMe && styles.rowMe]}>
                    <Text style={[styles.rank, isMe && styles.textMe]}>{entry.rank}</Text>
                    <Avatar pfpNumber={entry.pfpNumber} pfpUrl={entry.pfpUrl} size={36} />
                    <Text style={[styles.name, isMe && styles.textMe]} numberOfLines={1}>
                      {entry.fullName || 'Unnamed user'}
                      {isMe ? ' (You)' : ''}
                    </Text>
                    <Text style={[styles.score, isMe && styles.textMe]}>
                      {entry.score ?? 0}/{entry.maxScore ?? 0}
                    </Text>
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.glassBorder2,
  },
  // The viewer's own row — a lighter glass fill + border, same "raised"
  // visual language GlassSurface itself uses, no color hue per the app's
  // text-color rule. Text inside switches to the brightest grey so it
  // reads as emphasized against the tint.
  rowMe: {
    backgroundColor: COLORS.bgElevated2,
    borderWidth: 1,
    borderColor: COLORS.glassHighlight,
    borderBottomWidth: 0,
  },
  rank: {
    width: 22,
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: COLORS.grey500,
    textAlign: 'center',
  },
  name: {
    flex: 1,
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  score: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: COLORS.grey100,
  },
  textMe: {
    color: COLORS.grey100,
  },
});
