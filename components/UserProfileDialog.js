import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import Avatar from './Avatar';
import { COLORS, FONTS } from '../constants/theme';
import { roleInfo } from '../constants/roles';
import { fetchUserProfile } from '../lib/profile';

function DetailRow({ label, value }) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value || '—'}</Text>
    </View>
  );
}

function placeFrom(profile) {
  return [profile.city, profile.state, profile.country].filter(Boolean).join(', ');
}

// Opened by tapping someone else's Avatar — e.g. the requester's photo on a
// Consult Psychologist request, or a requester row in Service Registrations.
// Shows full details (name, phone, place, school, role) only if that
// profile is public, the viewer owns it, or the viewer is a mod — otherwise
// just the name + avatar (see getUserProfile in the Lambda).
//
// A plain View, not a Modal — same reasoning as ConfirmDialog: this is
// almost always opened from inside a dialog that's already a Modal (the
// consult request detail, a service's registrations list), and RN/Android
// doesn't reliably deliver touches to a second Modal stacked on the first.
// The one call site where this isn't already true (NotificationsPage's
// request list row) wraps it in a Modal itself instead.
export default function UserProfileDialog({ visible, userId, onClose }) {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible || !userId) return;
    let cancelled = false;
    setProfile(null);
    setError('');
    setLoading(true);
    fetchUserProfile(userId).then(({ profile: p, error: loadError }) => {
      if (cancelled) return;
      setProfile(p);
      setLoading(false);
      if (loadError) setError(loadError.message || 'Could not load this profile.');
    });
    return () => {
      cancelled = true;
    };
  }, [visible, userId]);

  if (!visible) return null;

  return (
    <View style={StyleSheet.absoluteFill}>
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
            <Text style={styles.title}>Profile</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={20} color={COLORS.textPrimary} />
            </Pressable>
          </View>

          {loading && <ActivityIndicator style={styles.loading} color={COLORS.textAccent} />}

          {!!error && <Text style={styles.error}>{error}</Text>}

          {!loading && profile && (
            <>
              <View style={styles.identityRow}>
                <Avatar pfpNumber={profile.pfpNumber} pfpUrl={profile.pfpUrl} size={64} />
                <Text style={styles.name} numberOfLines={1}>
                  {profile.fullName || 'Unnamed user'}
                </Text>
              </View>

              {profile.isPublic === false ? (
                <Text style={styles.privateNote}>This profile is private.</Text>
              ) : (
                <View style={styles.details}>
                  {/* Only the owner and mods get mobileNumber back from
                      /users/:id/profile now — making a profile public no
                      longer publishes a phone number. */}
                  {!!profile.mobileNumber && <DetailRow label="Phone Number" value={profile.mobileNumber} />}
                  <DetailRow label="Place" value={placeFrom(profile)} />
                  <DetailRow label="School" value={profile.schoolName} />
                  <DetailRow label="Role" value={roleInfo(profile.role).label} />
                </View>
              )}
            </>
          )}
        </GlassSurface>
      </View>
    </View>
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
    maxWidth: 360,
    backgroundColor: '#ffffff',
  },
  cardContent: {
    padding: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  title: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  loading: {
    marginVertical: 20,
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#b91c1c',
  },
  identityRow: {
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  name: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  privateNote: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: 'rgba(0,0,0,0.5)',
    textAlign: 'center',
    paddingVertical: 8,
  },
  details: {
    gap: 0,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0,0,0,0.08)',
  },
  detailLabel: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: 'rgba(0,0,0,0.5)',
  },
  detailValue: {
    flex: 1,
    marginLeft: 12,
    textAlign: 'right',
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
});
