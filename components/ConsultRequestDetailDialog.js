import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import Avatar from './Avatar';
import UserProfileDialog from './UserProfileDialog';
import { COLORS, FONTS } from '../constants/theme';

function DetailRow({ label, value }) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value || '—'}</Text>
    </View>
  );
}

function formatSentAt(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

// Team-member/mod-only: the full contents of a "Consult a Psychologist"
// request, opened by tapping its row under the Requests tab in
// Notifications. "Clear Request" only removes it from this viewer's own
// list — other recipients and the original sender are unaffected.
export default function ConsultRequestDetailDialog({ visible, request, onClose, onClear }) {
  const [clearing, setClearing] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  if (!visible || !request) return null;

  const handleClear = async () => {
    setClearing(true);
    await onClear(request.id);
    setClearing(false);
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalRoot}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <View style={styles.centerWrap} pointerEvents="box-none">
          <GlassSurface radius={24} style={styles.card} contentStyle={styles.cardContent}>
            <View style={styles.header}>
              <Text style={styles.title}>Psychologist Request</Text>
              <Pressable onPress={onClose} hitSlop={10}>
                <Ionicons name="close" size={20} color={COLORS.textPrimary} />
              </Pressable>
            </View>

            <View style={styles.identityRow}>
              <Pressable onPress={() => setProfileOpen(true)}>
                <Avatar pfpNumber={request.pfpNumber} pfpUrl={request.pfpUrl} size={44} />
              </Pressable>
              <View style={styles.identityText}>
                <Text style={styles.identityName} numberOfLines={1}>
                  {request.fullName || 'Unnamed user'}
                </Text>
                <Text style={styles.identityMeta}>Sent {formatSentAt(request.createdAt)}</Text>
              </View>
            </View>

            <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
              <DetailRow label="Name" value={request.fullName} />
              <DetailRow label="Phone Number" value={request.mobileNumber} />

              <Text style={styles.problemLabel}>Problem</Text>
              <Text style={styles.problemText}>{request.problem}</Text>
            </ScrollView>

            <Pressable style={styles.clearButton} onPress={handleClear} disabled={clearing}>
              {clearing ? (
                <ActivityIndicator color="#b91c1c" />
              ) : (
                <Text style={styles.clearButtonText}>Clear Request</Text>
              )}
            </Pressable>
          </GlassSurface>
        </View>

        {/* Nested inside this same Modal, not a separate one — see
            UserProfileDialog's own comment for why. */}
        <UserProfileDialog visible={profileOpen} userId={request.requestedBy} onClose={() => setProfileOpen(false)} />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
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
    maxHeight: '80%',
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
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  identityText: {
    flex: 1,
  },
  identityName: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  identityMeta: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: 'rgba(0,0,0,0.5)',
    marginTop: 2,
  },
  body: {
    maxHeight: 320,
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
  problemLabel: {
    marginTop: 14,
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: 'rgba(0,0,0,0.5)',
    marginBottom: 6,
  },
  problemText: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textPrimary,
    paddingBottom: 6,
  },
  clearButton: {
    marginTop: 14,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(185,28,28,0.4)',
  },
  clearButtonText: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: '#b91c1c',
  },
});
