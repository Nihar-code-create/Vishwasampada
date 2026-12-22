import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';
import { fetchTutorRequests, reviewTutorRequest } from '../lib/adminTutors';

const STATUS_INFO = {
  pending: { label: 'Pending', color: '#d97706' },
  verified: { label: 'Verified', color: '#16a34a' },
  denied: { label: 'Denied', color: '#dc2626' },
};

function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString();
}

export default function TutorRequestsPage() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actingId, setActingId] = useState(null);

  useEffect(() => {
    let cancelled = false;
    fetchTutorRequests().then(({ requests: list, error }) => {
      if (cancelled) return;
      setRequests(list);
      setLoadError(error ? error.message || 'Could not load tutor requests.' : '');
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleReview = async (id, action) => {
    setActingId(id);
    const { error } = await reviewTutorRequest(id, action);
    setActingId(null);
    if (error) return;
    setRequests((prev) =>
      prev.map((r) => (r.id === id ? { ...r, status: action === 'verify' ? 'verified' : 'denied' } : r))
    );
  };

  return (
    <View style={styles.container}>
      {loading && <ActivityIndicator style={styles.loading} />}

      {!!loadError && <Text style={styles.error}>{loadError}</Text>}

      {!loading && !loadError && requests.length === 0 && (
        <Text style={styles.empty}>No tutor requests yet.</Text>
      )}

      {!loading && (
        <View style={styles.list}>
          {requests.map((r) => {
            const status = STATUS_INFO[r.status] ?? STATUS_INFO.pending;
            return (
              <GlassSurface key={r.id} radius={18} intensity={40} contentStyle={styles.card}>
                <View style={styles.cardTop}>
                  {r.idPhotoUrl ? (
                    <Image source={{ uri: r.idPhotoUrl }} style={styles.photo} resizeMode="cover" />
                  ) : (
                    <View style={[styles.photo, styles.photoPlaceholder]}>
                      <Ionicons name="image-outline" size={20} color={COLORS.grey500} />
                    </View>
                  )}
                  <View style={styles.cardInfo}>
                    <Text style={styles.name} numberOfLines={1}>
                      {r.fullName || 'Unnamed user'}
                    </Text>
                    <Text style={styles.detail} numberOfLines={1}>
                      {r.email}
                    </Text>
                    {!!r.mobileNumber && (
                      <Text style={styles.detail} numberOfLines={1}>
                        {r.mobileNumber}
                      </Text>
                    )}
                    {!!r.schoolName && (
                      <Text style={styles.detail} numberOfLines={1}>
                        {r.schoolName}
                      </Text>
                    )}
                    <Text style={styles.detail}>Requested {formatDate(r.requestedAt)}</Text>
                  </View>
                  <View style={[styles.statusBadge, { backgroundColor: `${status.color}22` }]}>
                    <Text style={[styles.statusBadgeText, { color: COLORS.grey100 }]}>{status.label}</Text>
                  </View>
                </View>

                {r.status === 'pending' && (
                  <View style={styles.actions}>
                    <Pressable
                      style={[styles.actionButton, styles.denyButton]}
                      onPress={() => handleReview(r.id, 'deny')}
                      disabled={actingId === r.id}
                    >
                      {actingId === r.id ? (
                        <ActivityIndicator color={COLORS.grey100} size="small" />
                      ) : (
                        <Text style={styles.denyButtonText}>Deny</Text>
                      )}
                    </Pressable>
                    <Pressable
                      style={[styles.actionButton, styles.verifyButton]}
                      onPress={() => handleReview(r.id, 'verify')}
                      disabled={actingId === r.id}
                    >
                      {actingId === r.id ? (
                        <ActivityIndicator color="#ffffff" size="small" />
                      ) : (
                        <Text style={styles.verifyButtonText}>Verify</Text>
                      )}
                    </Pressable>
                  </View>
                )}
              </GlassSurface>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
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
    color: COLORS.grey300,
  },
  list: {
    gap: 10,
  },
  card: {
    padding: 12,
    gap: 12,
  },
  cardTop: {
    flexDirection: 'row',
    gap: 12,
  },
  photo: {
    width: 56,
    height: 56,
    borderRadius: 10,
  },
  photoPlaceholder: {
    backgroundColor: COLORS.glassTop,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardInfo: {
    flex: 1,
    gap: 2,
  },
  name: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  detail: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: COLORS.grey500,
  },
  statusBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  statusBadgeText: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
  },
  actionButton: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  denyButton: {
    backgroundColor: 'rgba(220,38,38,0.12)',
  },
  denyButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: COLORS.grey100,
  },
  verifyButton: {
    backgroundColor: '#16a34a',
  },
  verifyButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: '#ffffff',
  },
});
