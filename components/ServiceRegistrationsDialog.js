import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import Avatar from './Avatar';
import UserProfileDialog from './UserProfileDialog';
import { COLORS, FONTS } from '../constants/theme';
import { fetchServiceRegistrations } from '../lib/services';

function formatRequestedAt(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString();
}

// Mod-only: who has tapped Request Service, styled like the row list in
// UsersPage.js (Avatar + name in a GlassSurface row).
export default function ServiceRegistrationsDialog({ visible, service, onClose }) {
  const [registrations, setRegistrations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [profileId, setProfileId] = useState(null);

  useEffect(() => {
    if (!visible || !service) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    fetchServiceRegistrations(service.id).then(({ registrations: list, error: loadError }) => {
      if (cancelled) return;
      setRegistrations(list);
      setError(loadError ? loadError.message || 'Could not load registrations.' : '');
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [visible, service]);

  if (!visible || !service) return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />

      <View style={styles.centerWrap} pointerEvents="box-none">
        <GlassSurface
          radius={24}
          intensity={100}
          overlayOpacity={1}
          style={styles.card}
          contentStyle={styles.cardContent}
        >
          <View style={styles.header}>
            <Text style={styles.title} numberOfLines={1}>
              {service.title} — Requests
            </Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={20} color={COLORS.textPrimary} />
            </Pressable>
          </View>

          {loading && <ActivityIndicator style={styles.loading} color={COLORS.textAccent} />}

          {!!error && <Text style={styles.error}>{error}</Text>}

          {!loading && !error && registrations.length === 0 && (
            <Text style={styles.empty}>No one has requested this yet.</Text>
          )}

          {!loading && registrations.length > 0 && (
            <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
              {registrations.map((r) => (
                <View key={r.id} style={styles.row}>
                  <Pressable onPress={() => setProfileId(r.id)}>
                    <Avatar pfpNumber={r.pfpNumber} pfpUrl={r.pfpUrl} size={40} />
                  </Pressable>
                  <View style={styles.rowText}>
                    <Text style={styles.rowName} numberOfLines={1}>
                      {r.fullName || 'Unnamed user'}
                    </Text>
                    <Text style={styles.rowKind}>Requested {formatRequestedAt(r.registeredAt)}</Text>
                  </View>
                </View>
              ))}
            </ScrollView>
          )}
        </GlassSurface>
      </View>

      {/* Nested inside this same Modal, not a separate one — see
          UserProfileDialog's own comment for why. */}
      <UserProfileDialog visible={!!profileId} userId={profileId} onClose={() => setProfileId(null)} />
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
    maxHeight: '75%',
    backgroundColor: '#ffffff',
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
    color: '#b91c1c',
  },
  empty: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: 'rgba(0,0,0,0.5)',
    textAlign: 'center',
    paddingVertical: 20,
  },
  list: {
    maxHeight: 360,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.06)',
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
    color: 'rgba(0,0,0,0.5)',
    marginTop: 2,
  },
});
