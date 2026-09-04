import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { FONTS } from '../constants/theme';
import { useStreak } from '../contexts/StreakContext';

const DISPLAY_MS = 1900;

export default function StreakCelebration() {
  const { celebration, hideCelebration } = useStreak();
  const { visible, streak } = celebration;

  const scale = useSharedValue(0);
  const opacity = useSharedValue(0);
  const flicker = useSharedValue(0);
  const textOpacity = useSharedValue(0);
  const textTranslate = useSharedValue(8);

  useEffect(() => {
    if (!visible) return undefined;

    opacity.value = withTiming(1, { duration: 150 });
    scale.value = withSequence(
      withTiming(1.15, { duration: 380, easing: Easing.out(Easing.back(2)) }),
      withTiming(1, { duration: 160, easing: Easing.out(Easing.quad) })
    );
    flicker.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 260, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 260, easing: Easing.inOut(Easing.sin) })
      ),
      4,
      true
    );
    textOpacity.value = withDelay(280, withTiming(1, { duration: 250 }));
    textTranslate.value = withDelay(
      280,
      withTiming(0, { duration: 250, easing: Easing.out(Easing.quad) })
    );

    const hideTimer = setTimeout(() => {
      textOpacity.value = withTiming(0, { duration: 200 });
      scale.value = withTiming(0.85, { duration: 260 });
      opacity.value = withTiming(0, { duration: 260 }, (finished) => {
        if (finished) runOnJS(hideCelebration)();
      });
    }, DISPLAY_MS);

    return () => clearTimeout(hideTimer);
  }, [visible]);

  const flameStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value + flicker.value * 0.06 }, { translateY: -flicker.value * 3 }],
  }));

  const textStyle = useAnimatedStyle(() => ({
    opacity: textOpacity.value,
    transform: [{ translateY: textTranslate.value }],
  }));

  if (!visible) return null;

  return (
    <View style={styles.overlay} pointerEvents="none">
      <View style={styles.card}>
        <Animated.View style={flameStyle}>
          <Ionicons name="flame" size={64} color="#ff7a1a" />
        </Animated.View>
        <Animated.Text style={[styles.text, textStyle]}>New Streak: {streak}</Animated.Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 999,
    elevation: 999,
  },
  card: {
    alignItems: 'center',
    paddingVertical: 22,
    paddingHorizontal: 30,
    borderRadius: 24,
    backgroundColor: 'rgba(28,20,8,0.78)',
    gap: 10,
  },
  text: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: '#ffffff',
    letterSpacing: 0.3,
  },
});
