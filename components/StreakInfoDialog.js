import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';

const POINTS = [
  'Win any one game today — Sudoku, Word Scramble, Memory Cards, Matchstick, or Vedic Maths — to keep your flame going.',
  'Your streak goes up by 1 for every day you get at least one win.',
  'Only the first win of the day counts — extra wins the same day won’t push the number up any faster.',
  'Miss a full day with no win and the streak resets — your next win after that starts back at 1.',
];

// Explains the same rule AppHeader's StreakCard pill enforces (see
// lib/streak.js / the server's recordWin) — shown when a logged-in user taps
// the pill, since a signed-out tap opens AuthModal instead.
export default function StreakInfoDialog({ visible, onClose }) {
  if (!visible) return null;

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
              <View style={styles.headerTitleRow}>
                <Ionicons name="flame" size={20} color={COLORS.mango} />
                <Text style={styles.title}>How Streaks Work</Text>
              </View>
              <Pressable onPress={onClose} hitSlop={10}>
                <Ionicons name="close" size={20} color={COLORS.textPrimary} />
              </Pressable>
            </View>

            {POINTS.map((point, i) => (
              <View key={i} style={styles.pointRow}>
                <View style={styles.bullet} />
                <Text style={styles.pointText}>{point}</Text>
              </View>
            ))}

            <Pressable style={styles.gotItButton} onPress={onClose}>
              <LinearGradient
                colors={COLORS.indicator}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.gotItFill}
              >
                <Text style={styles.gotItText}>Got it</Text>
              </LinearGradient>
            </Pressable>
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
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 400,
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
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontFamily: FONTS.bold,
    fontSize: 17,
    color: COLORS.textPrimary,
  },
  pointRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 12,
  },
  bullet: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginTop: 6,
    backgroundColor: COLORS.mango,
  },
  pointText: {
    flex: 1,
    fontFamily: FONTS.regular,
    fontSize: 13,
    lineHeight: 19,
    color: 'rgba(0,0,0,0.65)',
  },
  gotItButton: {
    marginTop: 8,
    borderRadius: 14,
    overflow: 'hidden',
  },
  gotItFill: {
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gotItText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#1c1408',
  },
});
