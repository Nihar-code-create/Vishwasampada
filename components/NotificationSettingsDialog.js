import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import CapsuleToggle from './CapsuleToggle';
import { COLORS, FONTS } from '../constants/theme';
import { getNotificationPrefs, saveNotificationPrefs } from '../lib/notificationSettings';
import { rearmQuoteNotification } from '../lib/quoteNotifications';

const WATER_MODE_OPTIONS = [
  { value: 'notification', label: 'Notification' },
  { value: 'alarm', label: 'Alarm' },
];

export default function NotificationSettingsDialog({ visible, onClose }) {
  const [prefs, setPrefs] = useState(null);

  useEffect(() => {
    if (!visible) return;
    getNotificationPrefs().then(setPrefs);
  }, [visible]);

  if (!visible || !prefs) return null;

  const update = (patch) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    saveNotificationPrefs(next);
    if ('allEnabled' in patch || 'quoteEnabled' in patch) {
      // The one place the POST_NOTIFICATIONS prompt is allowed to appear:
      // the user has just asked for notifications, so the system dialog
      // arrives with obvious context. The launch-time re-arm only checks
      // (see rearmQuoteNotification). Requesting only when the toggles
      // land ON keeps turning them *off* from raising a prompt.
      rearmQuoteNotification({ requestPermission: next.allEnabled && next.quoteEnabled });
    }
  };

  const disabled = !prefs.allEnabled;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />

      <View style={styles.centerWrap} pointerEvents="box-none">
        <GlassSurface radius={24} intensity={100} overlayOpacity={1} style={styles.card} contentStyle={styles.cardContent}>
          <View style={styles.header}>
            <Text style={styles.title}>Notifications</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={20} color={COLORS.textPrimary} />
            </Pressable>
          </View>

          <View style={styles.row}>
            <Text style={styles.rowLabel}>All notifications</Text>
            <CapsuleToggle value={prefs.allEnabled} onValueChange={(v) => update({ allEnabled: v })} />
          </View>

          <View style={styles.row}>
            <Text style={[styles.rowLabel, disabled && styles.rowLabelDisabled]}>Quote notifications</Text>
            <CapsuleToggle
              value={prefs.quoteEnabled}
              onValueChange={(v) => update({ quoteEnabled: v })}
              disabled={disabled}
            />
          </View>

          <View style={[styles.row, styles.waterRow]}>
            <Text style={[styles.rowLabel, disabled && styles.rowLabelDisabled]}>Water reminders</Text>
            <View style={styles.segmented}>
              {WATER_MODE_OPTIONS.map((option) => {
                const active = prefs.waterMode === option.value;
                return (
                  <Pressable
                    key={option.value}
                    disabled={disabled}
                    style={[styles.segment, active && styles.segmentActive]}
                    onPress={() => update({ waterMode: option.value })}
                  >
                    <Text
                      style={[
                        styles.segmentText,
                        active && styles.segmentTextActive,
                        disabled && styles.rowLabelDisabled,
                      ]}
                    >
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={[styles.row, styles.lastRow]}>
            <Text style={[styles.rowLabel, disabled && styles.rowLabelDisabled]}>Updates notifications</Text>
            <CapsuleToggle
              value={prefs.updatesEnabled}
              onValueChange={(v) => update({ updatesEnabled: v })}
              disabled={disabled}
            />
          </View>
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
    backgroundColor: '#ffffff',
  },
  cardContent: {
    padding: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  title: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.08)',
  },
  lastRow: {
    borderBottomWidth: 0,
  },
  waterRow: {
    gap: 8,
  },
  rowLabel: {
    fontFamily: FONTS.medium,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  rowLabelDisabled: {
    color: 'rgba(0,0,0,0.35)',
  },
  segmented: {
    flexDirection: 'row',
    backgroundColor: 'rgba(0,0,0,0.06)',
    borderRadius: 999,
    padding: 3,
  },
  segment: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
  },
  segmentActive: {
    backgroundColor: COLORS.textAccent,
  },
  segmentText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: COLORS.textPrimary,
  },
  segmentTextActive: {
    color: '#1c1408',
  },
});
