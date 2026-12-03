import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import FluidGlassBackground from './FluidGlassBackground';
import WordScrambleGame from './WordScrambleGame';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';
import { SECONDS_PER_WORD, QUESTIONS_PER_ROUND } from '../lib/wordScramble';

const HOW_TO_PLAY = [
  'Choose a level from 1 to 20 — higher levels use longer, trickier words.',
  'Tap "Start" and a scrambled word appears as a row of letter tiles.',
  'Tap the letters in order to spell the real word — each tap fills the next empty slot above.',
  'Tap a filled slot to send that letter back down if you want to rearrange.',
  `You have ${SECONDS_PER_WORD} seconds per word before the timer bar runs out.`,
  `A round is ${QUESTIONS_PER_ROUND} words. Running out of time on any single word ends the round immediately.`,
  `Spell all ${QUESTIONS_PER_ROUND} words in time to win the round — otherwise tap "Retry" to try again from word one.`,
];

const USES_OF_WORD_SCRAMBLE = [
  'Builds vocabulary and spelling recall by forcing you to recognize a word from its letters alone.',
  'Sharpens pattern recognition, since spotting likely letter combinations gets faster with practice.',
  'Trains quick decision-making under a visible countdown, similar to real-world time pressure.',
  'Scales cleanly from short, easy words to genuinely challenging ones as you climb the levels.',
];

export default function WordScrambleScreen({ visible, onClose }) {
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
          <Text style={styles.pageTitle}>Word Scramble</Text>
          <View style={styles.headerSpacer} />
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <WordScrambleGame onQuit={onClose} />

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
            <Text style={styles.infoTitle}>Uses of Word Scramble</Text>
            {USES_OF_WORD_SCRAMBLE.map((line) => (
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
