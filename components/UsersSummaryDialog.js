import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';
import { ROLES, normalizeRole } from '../constants/roles';

export default function UsersSummaryDialog({ visible, users, onClose }) {
  if (!visible) return null;

  const counts = ROLES.map((role) => ({
    ...role,
    count: users.filter((u) => normalizeRole(u.role) === role.key).length,
  }));

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalRoot}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <View style={styles.centerWrap} pointerEvents="box-none">
          <GlassSurface
            radius={24}
            intensity={100}
            overlayOpacity={1}
            style={styles.card}
            contentStyle={styles.cardContent}
          >
            <View style={styles.header}>
              <Text style={styles.title}>Summary</Text>
              <Pressable onPress={onClose} hitSlop={10}>
                <Ionicons name="close" size={20} color={COLORS.textPrimary} />
              </Pressable>
            </View>

            <View style={styles.row}>
              <Text style={styles.rowLabel}>Total Users</Text>
              <Text style={styles.rowValue}>{users.length}</Text>
            </View>

            {counts.map((role) => (
              <View style={styles.row} key={role.key}>
                <View style={styles.rowLabelWrap}>
                  <View style={[styles.dot, { backgroundColor: role.color }]} />
                  <Text style={styles.rowLabel}>{role.label}</Text>
                </View>
                <Text style={styles.rowValue}>{role.count}</Text>
              </View>
            ))}
          </GlassSurface>
        </View>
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
    paddingHorizontal: 32,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#ffffff',
  },
  cardContent: {
    padding: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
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
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0,0,0,0.08)',
  },
  rowLabelWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  rowLabel: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  rowValue: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
});
