import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import FluidGlassBackground from './FluidGlassBackground';
import MatchstickGame from './MatchstickGame';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';

const HOW_TO_PLAY = [
  'Each puzzle shows a math equation — two numbers, an operator, and a result — built entirely out of matchsticks, the same way digits appear on an old digital clock.',
  'The equation as shown is deliberately wrong. Somewhere between 1 and 3 matchsticks are in the wrong place.',
  'Press and drag any matchstick to pick it up, then drop it onto one of the faint outlined slots to place it there.',
  'A matchstick can land on any empty slot of the same orientation — horizontal sticks only fit horizontal slots, vertical sticks only fit vertical slots — so you can move a stick between digits, or between a digit and the + / − sign.',
  'If you drop a stick somewhere that is not a valid slot, it springs back smoothly to where it started, so you can never lose track of a piece.',
  'A digit or operator that does not form a recognizable shape is tinted red, which is a helpful sign that a cell still needs adjusting.',
  'The puzzle is solved the moment the equation is true again — for example turning a wrong "5 + 3 = 2" into a correct "5 − 3 = 2" by relocating a single stick — and a confirmation banner appears above the board.',
  'The × sign is fixed and cannot be dragged; when the operator is ×, only the digits themselves can be adjusted.',
  'Tap "New Puzzle" any time for a freshly generated equation — every puzzle is built fresh and is always solvable by moving 1 to 3 sticks.',
];

const USES_OF_MATCHSTICKS = [
  'Trains lateral and reverse thinking: instead of solving forward from a question, you work backward from a wrong answer to find what small change fixes it.',
  'Builds quick arithmetic fluency, since checking whether a candidate move works means re-adding, re-subtracting, or re-multiplying single digits in your head each time.',
  'Sharpens visual pattern recognition, as you learn to recognize which digits are just one stick away from becoming another (like a 9 becoming an 8, or a 3 becoming a 9).',
  'Encourages structured trial and error — a valuable general problem-solving habit — since testing a move and undoing it is fast, cheap, and low-pressure here.',
  'A short, satisfying brain-teaser that fits into a spare minute or two, unlike longer puzzle formats that need sustained focus.',
  'Every equation is generated fresh with a guaranteed solution, so there is always a new logic puzzle waiting whenever you want a quick mental challenge.',
];

export default function MatchstickScreen({ visible, onClose }) {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withTiming(visible ? 1 : 0, {
      duration: 320,
      easing: Easing.out(Easing.cubic),
    });
  }, [visible]);

  const containerStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
  }));

  return (
    <Animated.View style={[styles.container, containerStyle]} pointerEvents={visible ? 'auto' : 'none'}>
      {visible && <FluidGlassBackground />}

      <SafeAreaView style={styles.safe}>
        <View style={styles.header}>
          <Pressable style={styles.backButton} onPress={onClose} hitSlop={10}>
            <Ionicons name="chevron-back" size={22} color={COLORS.textOnDark} />
          </Pressable>
          <Text style={styles.pageTitle}>Matchsticks</Text>
          <View style={styles.headerSpacer} />
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <MatchstickGame onQuit={onClose} />

          <GlassSurface radius={20} intensity={40} style={styles.infoCard} contentStyle={styles.infoContent}>
            <Text style={styles.infoTitle}>How to Play</Text>
            {HOW_TO_PLAY.map((line) => (
              <View key={line} style={styles.bulletRow}>
                <View style={styles.bulletDot} />
                <Text style={styles.infoText}>{line}</Text>
              </View>
            ))}
          </GlassSurface>

          <GlassSurface radius={20} intensity={40} style={styles.infoCard} contentStyle={styles.infoContent}>
            <Text style={styles.infoTitle}>Uses of Matchstick Puzzles</Text>
            {USES_OF_MATCHSTICKS.map((line) => (
              <View key={line} style={styles.bulletRow}>
                <View style={styles.bulletDot} />
                <Text style={styles.infoText}>{line}</Text>
              </View>
            ))}
          </GlassSurface>
        </ScrollView>
      </SafeAreaView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // On Android a plain position:absolute overlay isn't reliably stacked
  // above page content by render order alone — it needs an explicit
  // zIndex *and* elevation (same reasoning as SideMenu/StreakCelebration/
  // GiftOverlay's overlays), or it can render beneath the page
  // underneath it and swallow taps meant for its own content.
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: COLORS.deepMaroon,
    zIndex: 500,
    elevation: 500,
  },
  safe: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 8,
  },
  backButton: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageTitle: {
    flex: 1,
    textAlign: 'center',
    fontFamily: FONTS.bold,
    fontSize: 17,
    color: COLORS.textOnDark,
  },
  headerSpacer: {
    width: 32,
  },
  scrollContent: {
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 40,
    gap: 18,
  },
  infoCard: {
    width: '100%',
  },
  infoContent: {
    padding: 18,
  },
  infoTitle: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.textPrimary,
    marginBottom: 10,
  },
  infoText: {
    flex: 1,
    fontFamily: FONTS.regular,
    fontSize: 13,
    lineHeight: 19,
    color: 'rgba(0,0,0,0.65)',
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 10,
  },
  bulletDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: COLORS.textPrimary,
    marginTop: 7,
  },
});
