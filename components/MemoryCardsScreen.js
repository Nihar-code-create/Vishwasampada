import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import FluidGlassBackground from './FluidGlassBackground';
import MemoryCardsGame from './MemoryCardsGame';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';
import { TOTAL_PAIRS } from '../lib/memoryCards';

const HOW_TO_PLAY = [
  `${TOTAL_PAIRS * 2} cards are dealt face down, each showing the Vishwasampada logo on its back.`,
  'Tap any card to flip it face up and reveal the symbol hidden underneath.',
  'Tap a second card — if the two symbols match, both cards are removed to the Cards Bin above the grid.',
  'If the symbols do not match, both cards flip back face down after a moment so you can try again.',
  `Remember what you have already seen and where — that is the whole game. Find all ${TOTAL_PAIRS} matching pairs to win.`,
  'A timer starts the moment you flip your first card and stops the instant you find the last pair — beat your personal best to set a new record.',
  'Tap "New Game" any time for a freshly shuffled board.',
];

const USES_OF_MEMORY_CARDS = [
  'Strengthens short-term visual memory by repeatedly asking you to recall the exact position of something you saw only once.',
  'Builds concentration and attention to detail, since rushing through flips without observing costs you extra tries.',
  'Encourages a light, low-pressure strategy — deciding whether to test a hunch or scout a fresh card — that mirrors real decision-making under uncertainty.',
  'A quick, calming brain exercise that works well as a short mental break between other tasks.',
];

export default function MemoryCardsScreen({ visible, onClose }) {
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
          <Text style={styles.pageTitle}>Memory Cards</Text>
          <View style={styles.headerSpacer} />
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <MemoryCardsGame onQuit={onClose} />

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
            <Text style={styles.infoTitle}>Uses of Memory Cards</Text>
            {USES_OF_MEMORY_CARDS.map((line) => (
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
