import {
  ActivityIndicator,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import FadingCoverImage from './FadingCoverImage';
import FormattedText from './FormattedText';
import { COLORS, FONTS } from '../constants/theme';
import { serviceTypeLabel } from '../constants/services';

function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString();
}

const TYPE_BADGE_STYLE = {
  live: 'badgeLive',
  available: 'badgeAvailable',
  unavailable: 'badgeUnavailable',
};

// Mirrors BookDetailDialog, but the admin actions here are Edit + View
// Registrations — no separate delete icon, since delete lives inside
// ServiceEditDialog for this feature. "View Registrations" only shows for
// a button_type 'request' service — 'register'/'join_group' aren't tracked.
// A request isn't a one-way door: tapping "Requested" again aborts it.
export default function ServiceDetailDialog({
  service,
  isAdmin,
  working,
  onClose,
  onToggleRequest,
  onEdit,
  onViewRegistrations,
}) {
  const { height: windowHeight } = useWindowDimensions();
  if (!service) return null;

  const isUnavailable = service.serviceType === 'unavailable';
  const disabled = working || isUnavailable;

  let actionLabel;
  if (isUnavailable) {
    actionLabel = 'Not Available';
  } else if (service.buttonType === 'request') {
    actionLabel = service.isRegistered ? 'Requested — Tap to Cancel' : 'Request Service';
  } else if (service.buttonType === 'register') {
    actionLabel = 'Register';
  } else {
    actionLabel = 'Join Group';
  }

  const handlePress = () => {
    if (disabled) return;
    if (service.buttonType === 'request') {
      onToggleRequest(service);
      return;
    }
    Linking.openURL(service.actionUrl).catch(() => {});
  };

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
          <Pressable style={styles.closeButton} onPress={onClose} hitSlop={10}>
            <Ionicons name="close" size={20} color={COLORS.textPrimary} />
          </Pressable>

          {isAdmin && (
            <View style={styles.adminActions}>
              <Pressable style={styles.adminActionButton} onPress={() => onEdit(service)} hitSlop={8}>
                <Ionicons name="pencil-outline" size={16} color={COLORS.grey300} />
              </Pressable>
              {service.buttonType === 'request' && (
                <Pressable style={styles.adminActionButton} onPress={() => onViewRegistrations(service)} hitSlop={8}>
                  <Ionicons name="people-outline" size={16} color={COLORS.grey300} />
                </Pressable>
              )}
            </View>
          )}

          <ScrollView
            style={{ maxHeight: Math.round(windowHeight * 0.6) }}
            showsVerticalScrollIndicator={false}
          >
            <FadingCoverImage uri={service.coverUrl} style={styles.cover} imageStyle={styles.coverImage} />

            <Pressable
              style={[
                styles.actionButton,
                service.isRegistered && styles.actionButtonRequested,
                !working && disabled && styles.actionButtonDisabled,
              ]}
              onPress={handlePress}
              disabled={disabled}
            >
              {working ? (
                <ActivityIndicator size="small" color={service.isRegistered ? COLORS.grey100 : '#1c1408'} />
              ) : (
                <Text style={[styles.actionButtonText, service.isRegistered && styles.actionButtonTextRequested]}>
                  {actionLabel}
                </Text>
              )}
            </Pressable>

            <Text style={styles.title}>{service.title}</Text>

            <View style={styles.badgeRow}>
              <View style={[styles.badge, styles[TYPE_BADGE_STYLE[service.serviceType]]]}>
                <Text style={styles.badgeText}>{serviceTypeLabel(service.serviceType)}</Text>
              </View>
            </View>

            {!!service.description && <FormattedText text={service.description} style={styles.description} />}

            {isAdmin && (
              <View style={styles.metaRow}>
                <Text style={styles.meta}>Created {formatDate(service.createdAt)}</Text>
                {service.buttonType === 'request' && (
                  <Text style={styles.meta}>{service.registrationCount} requested</Text>
                )}
              </View>
            )}
          </ScrollView>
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
  title: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 10,
  },
  badge: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: COLORS.glassTop,
  },
  badgeLive: {
    backgroundColor: 'rgba(22,163,74,0.15)',
  },
  badgeAvailable: {
    backgroundColor: 'rgba(37,99,235,0.14)',
  },
  badgeUnavailable: {
    backgroundColor: 'rgba(185,28,28,0.12)',
  },
  badgeText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: COLORS.textPrimary,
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
  actionButtonRequested: {
    backgroundColor: COLORS.glassTop,
  },
  actionButtonDisabled: {
    opacity: 0.5,
  },
  actionButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#1c1408',
  },
  actionButtonTextRequested: {
    color: COLORS.grey100,
  },
});
