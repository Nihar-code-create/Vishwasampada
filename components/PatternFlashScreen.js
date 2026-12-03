import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import FluidGlassBackground from './FluidGlassBackground';
import PatternFlashGame from './PatternFlashGame';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';
import { ROUND_WIN_THRESHOLD } from '../lib/patternFlash';

const HOW_TO_PLAY = [
  'Pick a speed from 1 (slow) to 3 (fast), then tap "Start".',
  'Watch the four tiles — one lights up at a time in a growing sequence.',
  'Once the tiles stop flashing, tap them back in the exact same order.',
  'Get it right and the sequence replays with one more tile added.',
  'Tap the wrong tile at any point and the round ends — tap "Retry" to try again.',
  `Clear ${ROUND_WIN_THRESHOLD} rounds in one session to count it as a win for your streak.`,
];

const USES_OF_PATTERN_FLASH = [
  'Builds short-term and working memory by forcing you to hold a growing sequence in mind.',
  'Sharpens visual attention and focus, since missing one flash breaks the whole chain.',
  'Encourages calm, unhurried recall — there is no input timer, only the sequence itself.',
  'Scales difficulty naturally: every round is a little longer than the last.',
];

export default function PatternFlashScreen({ visible, onClose }) {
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
          <Text style={styles.pageTitle}>Pattern Flash</Text>
          <View style={styles.headerSpacer} />
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <PatternFlashGame onQuit={onClose} />

          <GlassSurface radius={20} contentStyle={styles.infoContent} style={styles.infoCard}>
            <Text style={styles.infoTitle}>How to Play</Text>
            {HOW_TO_PLAY.map((line) => (
              <View key={line} style={styles.bulletRow}>
                <View style={styles.bulletDot} />
                <Text style={styles.infoText}>{line}</Text>
              </View>
            ))}
          </GlassSurface>

          <GlassSurface radius={20} contentStyle={styles.infoContent} style={styles.infoCard}>
            <Text style={styles.infoTitle}>Uses of Pattern Flash</Text>
            {USES_OF_PATTERN_FLASH.map((line) => (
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
