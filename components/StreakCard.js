import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import AuthModal from './AuthModal';
import StreakInfoDialog from './StreakInfoDialog';
import { COLORS, FONTS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';
import { useStreak } from '../contexts/StreakContext';

// The mango-to-saffron streak pill from the redesign — a slow flame wiggle
// plus a glow pulse, the only two looping animations outside the background.
// Tapping it means different things depending on whether anyone's signed
// in: a signed-out tap is the "LOG IN" label's only way into AuthModal,
// while a signed-in tap (where it's just showing a day count) explains how
// the streak itself works instead.
export default function StreakCard() {
  const { user } = useAuth();
  const { streak } = useStreak();
  const [authOpen, setAuthOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const flame = useSharedValue(0);
  const glow = useSharedValue(0);

  useEffect(() => {
    flame.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 1300, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );
    glow.value = withRepeat(withTiming(1, { duration: 2600, easing: Easing.out(Easing.ease) }), -1, false);
  }, [flame, glow]);

  const flameStyle = useAnimatedStyle(() => ({
    transform: [
      { scale: 1 + flame.value * 0.14 },
      { rotate: `${-flame.value * 5}deg` },
    ],
  }));

  const glowStyle = useAnimatedStyle(() => ({
    shadowOpacity: 0.6 * (1 - glow.value),
    shadowRadius: 2 + glow.value * 14,
  }));

  return (
    <Pressable onPress={() => (user ? setInfoOpen(true) : setAuthOpen(true))} hitSlop={6}>
      <Animated.View style={[styles.glowWrap, glowStyle]}>
        <LinearGradient
          colors={[COLORS.mango, COLORS.saffron]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.chip}
        >
          <Animated.View style={flameStyle}>
            <Ionicons name="flame" size={17} color={COLORS.ink} />
          </Animated.View>
          <Text style={styles.count}>{user ? streak : 0}</Text>
          <Text style={styles.label}>{user ? 'DAYS' : 'LOG IN'}</Text>
        </LinearGradient>
      </Animated.View>

      <AuthModal visible={authOpen} onClose={() => setAuthOpen(false)} />
      <StreakInfoDialog visible={infoOpen} onClose={() => setInfoOpen(false)} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Matching borderRadius here keeps the animated glow rounded instead of a square halo behind the pill.
  glowWrap: {
    borderRadius: 999,
    shadowColor: COLORS.mango,
    shadowOffset: { width: 0, height: 6 },
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 999,
  },
  count: {
    fontFamily: FONTS.extraBold,
    fontSize: 16,
    color: COLORS.ink,
  },
  label: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    color: COLORS.ink,
    letterSpacing: 0.6,
  },
});
