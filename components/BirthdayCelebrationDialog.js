import { useEffect, useMemo } from 'react';
import { Modal, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { COLORS, FONTS } from '../constants/theme';

const PIECE_COUNT = 36;
const PIECE_COLORS = ['#f4c430', '#e76f51', '#2a9d8f', '#e63946', '#8ab4f8', '#f1c0e8'];
const CELEBRATION_MS = 2800;

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

function ConfettiPiece({ index, screenWidth, screenHeight }) {
  const fall = useSharedValue(0);
  const startX = useMemo(() => randomBetween(0, screenWidth), [screenWidth]);
  const drift = useMemo(() => randomBetween(-40, 40), []);
  const size = useMemo(() => randomBetween(6, 12), []);
  const color = PIECE_COLORS[index % PIECE_COLORS.length];
  const delay = useMemo(() => randomBetween(0, 500), []);
  const duration = useMemo(() => randomBetween(1800, 2600), []);
  const spin = useMemo(() => randomBetween(180, 720) * (Math.random() > 0.5 ? 1 : -1), []);

  useEffect(() => {
    fall.value = withDelay(delay, withTiming(1, { duration, easing: Easing.in(Easing.quad) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: startX + drift * fall.value },
      { translateY: -40 + fall.value * (screenHeight + 80) },
      { rotate: `${spin * fall.value}deg` },
    ],
    opacity: 1 - Math.max(0, fall.value - 0.85) * (1 / 0.15),
  }));

  return (
    <Animated.View
      style={[
        styles.piece,
        { width: size, height: size * 1.6, backgroundColor: color, borderRadius: size * 0.2 },
        style,
      ]}
    />
  );
}

// Purely decorative, one-shot — Reanimated only (no new confetti
// dependency), matching this codebase's "custom-built animation over a new
// library" preference elsewhere (TimeStepper, DailyLimitPicker).
export default function BirthdayCelebrationDialog({ visible, age, onDone }) {
  const { width, height } = useWindowDimensions();
  const contentOpacity = useSharedValue(0);
  const contentScale = useSharedValue(0.85);

  useEffect(() => {
    if (!visible) return undefined;
    contentOpacity.value = withSequence(
      withTiming(1, { duration: 320, easing: Easing.out(Easing.quad) }),
      withDelay(CELEBRATION_MS - 700, withTiming(0, { duration: 380 }))
    );
    contentScale.value = withTiming(1, { duration: 420, easing: Easing.out(Easing.back(1.4)) });
    const timer = setTimeout(() => onDone?.(), CELEBRATION_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const contentStyle = useAnimatedStyle(() => ({
    opacity: contentOpacity.value,
    transform: [{ scale: contentScale.value }],
  }));

  if (!visible) return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => {}}>
      <View style={styles.overlay}>
        {Array.from({ length: PIECE_COUNT }).map((_, i) => (
          <ConfettiPiece key={i} index={i} screenWidth={width} screenHeight={height} />
        ))}

        <Animated.View style={[styles.content, contentStyle]} pointerEvents="none">
          <Text style={styles.emoji}>🎉</Text>
          <Text style={styles.title}>YAY you are {age} years old!</Text>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(28,20,8,0.88)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  piece: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  content: {
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  emoji: {
    fontSize: 56,
    marginBottom: 12,
  },
  title: {
    fontFamily: FONTS.bold,
    fontSize: 24,
    color: '#ffffff',
    textAlign: 'center',
  },
});
