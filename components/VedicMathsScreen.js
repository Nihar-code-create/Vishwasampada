import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import FluidGlassBackground from './FluidGlassBackground';
import VedicMathsGame from './VedicMathsGame';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';
import { SECONDS_PER_QUESTION, QUESTIONS_PER_ROUND } from '../lib/vedicMaths';

const HOW_TO_PLAY = [
  `Choose a level from 1 to 20 — higher levels use bigger numbers, making the equations harder to solve mentally.`,
  'Pick which operation you want to practice: addition, subtraction, multiplication, or division.',
  `Tap "Start" and an equation appears with four possible answers.`,
  `You have ${SECONDS_PER_QUESTION} seconds to tap the correct answer before the timer bar runs out.`,
  'Answering correctly moves you straight to the next equation with a fresh timer.',
  `A round is ${QUESTIONS_PER_ROUND} equations. Picking a wrong answer, or running out of time on any single one, ends the round immediately.`,
  `Solve all ${QUESTIONS_PER_ROUND} equations in time to win the round — otherwise tap "Retry" to try again from question one.`,
];

const USES_OF_VEDIC_MATHS = [
  'Builds true mental-math speed, since the tight per-question timer rewards instant recall over slow calculation.',
  'Trains focus under light pressure — a skill useful far beyond arithmetic, from exams to quick real-world decisions.',
  'Scales smoothly from easy to genuinely difficult, so it stays useful whether you are just starting out or already fast with numbers.',
  'Reinforces one operation at a time, letting you deliberately drill the specific skill — addition, subtraction, multiplication, or division — that needs the most work.',
];

export default function VedicMathsScreen({ visible, onClose }) {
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
          <Text style={styles.pageTitle}>Quick Math</Text>
          <View style={styles.headerSpacer} />
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <VedicMathsGame onQuit={onClose} />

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
            <Text style={styles.infoTitle}>Uses of Quick Math Practice</Text>
            {USES_OF_VEDIC_MATHS.map((line) => (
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
