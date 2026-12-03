import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import FluidGlassBackground from './FluidGlassBackground';
import SudokuGame from './SudokuGame';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';

const HOW_TO_PLAY = [
  'Sudoku is played on a 9x9 grid that is further divided into nine smaller 3x3 boxes, each marked off with a bolder border.',
  'Your goal is to fill every empty cell so that each row, each column, and each 3x3 box contains all nine digits, 1 through 9, with no digit repeated anywhere in that row, column, or box.',
  'Tap any empty cell to select it — the cells sharing its row, column, and box highlight, showing you exactly where that number cannot repeat.',
  'With a cell selected, tap a digit on the number pad below the board to place it there; tapping the same digit again removes it.',
  'If a number clashes with another in its row, column, or box, both cells turn red — that is your cue to reconsider that placement.',
  'Digits shown in bold black are the starting clues and cannot be changed; digits you enter appear in gold and can be edited or cleared at any time.',
  'Use the backspace icon in the number pad to clear whatever digit sits in the currently selected cell.',
  'The puzzle is solved the moment every cell is filled correctly with no conflicts remaining, and a confirmation banner appears above the board.',
  'Tap "New Game" whenever you want a freshly generated puzzle — every puzzle has a guaranteed unique solution.',
];

const USES_OF_SUDOKU = [
  'Sharpens logical thinking by training you to work through constraints and eliminate possibilities systematically, a skill that transfers directly to problem-solving in everyday life.',
  'Strengthens short-term memory and concentration, since holding several rows, columns, and boxes in mind at once keeps your working memory actively engaged.',
  'Improves pattern recognition — with regular practice you start spotting forced placements and hidden pairs at a glance instead of scanning the whole board each time.',
  'Offers a calm, screen-time-well-spent way to unwind, giving your mind a focused, low-stakes challenge without the pressure of a timer or an opponent.',
  'Builds patience and persistence, since tougher puzzles reward slow, careful deduction over guessing, reinforcing a habit of methodical thinking.',
  'Provides a light mental warm-up or wind-down that fits into a few spare minutes, making it an easy habit to pick up anywhere on your phone.',
  'Every puzzle here is freshly generated with a guaranteed unique solution, so there is always a new, fair challenge waiting whenever you tap "New Game".',
];

export default function SudokuScreen({ visible, onClose }) {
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
          <Text style={styles.pageTitle}>Sudoku</Text>
          <View style={styles.headerSpacer} />
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <SudokuGame onQuit={onClose} />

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
            <Text style={styles.infoTitle}>Uses of Sudoku</Text>
            {USES_OF_SUDOKU.map((line) => (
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
