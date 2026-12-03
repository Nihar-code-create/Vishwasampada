import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';
import { clearLocalCareerPlans, getLocalCareerPlanStorageStats } from '../lib/careerPlannerStorage';

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function DataStorageDialog({ visible, onClose }) {
  const [stats, setStats] = useState({ count: 0, totalBytes: 0 });
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setConfirming(false);
    setStats(getLocalCareerPlanStorageStats());
  }, [visible]);

  if (!visible) return null;

  const handleClear = () => {
    clearLocalCareerPlans();
    setStats({ count: 0, totalBytes: 0 });
    setConfirming(false);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />

      <View style={styles.centerWrap} pointerEvents="box-none">
        <GlassSurface radius={24} intensity={100} overlayOpacity={1} style={styles.card} contentStyle={styles.cardContent}>
          <View style={styles.header}>
            <Text style={styles.title}>Data & storage</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={20} color={COLORS.textPrimary} />
            </Pressable>
          </View>

          <Text style={styles.helperText}>
            Career Planner plans you've generated are saved on this device only, in their own folder — not your
            photo gallery. They only reach your gallery if you tap "Download flow chart" on one.
          </Text>

          <View style={styles.statsRow}>
            <View style={styles.statBox}>
              <Text style={styles.statValue}>{stats.count}</Text>
              <Text style={styles.statLabel}>Saved plans</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statValue}>{formatBytes(stats.totalBytes)}</Text>
              <Text style={styles.statLabel}>Storage used</Text>
            </View>
          </View>

          {!confirming ? (
            <Pressable
              style={styles.clearButton}
              onPress={() => setConfirming(true)}
              disabled={stats.count === 0}
            >
              <Text style={[styles.clearButtonText, stats.count === 0 && styles.clearButtonTextDisabled]}>
                Clear all saved plans
              </Text>
            </Pressable>
          ) : (
            <View style={styles.confirmPanel}>
              <Text style={styles.confirmText}>Delete all {stats.count} saved plan(s) from this device?</Text>
              <View style={styles.confirmActions}>
                <Pressable style={styles.cancelButton} onPress={() => setConfirming(false)}>
                  <Text style={styles.cancelButtonText}>Cancel</Text>
                </Pressable>
                <Pressable style={[styles.deleteButton, styles.confirmActionFlex]} onPress={handleClear}>
                  <Text style={styles.deleteButtonText}>Delete all</Text>
                </Pressable>
              </View>
            </View>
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
    marginBottom: 16,
  },
  title: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  helperText: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: 'rgba(0,0,0,0.55)',
    marginBottom: 16,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 18,
  },
  statBox: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.05)',
  },
  statValue: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  statLabel: {
    fontFamily: FONTS.medium,
    fontSize: 10,
    color: 'rgba(0,0,0,0.5)',
    textAlign: 'center',
    marginTop: 4,
  },
  clearButton: {
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(220,38,38,0.1)',
  },
  clearButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#dc2626',
  },
  clearButtonTextDisabled: {
    color: 'rgba(0,0,0,0.35)',
  },
  confirmPanel: {
    gap: 4,
  },
  confirmText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#b91c1c',
    marginBottom: 12,
  },
  confirmActions: {
    flexDirection: 'row',
    gap: 10,
  },
  confirmActionFlex: {
    flex: 1,
  },
  cancelButton: {
    flex: 1,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
  cancelButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  deleteButton: {
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    backgroundColor: '#dc2626',
  },
  deleteButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#fff',
  },
});
