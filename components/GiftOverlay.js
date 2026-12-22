import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import ScratchCard from './ScratchCard';
import { COLORS, FONTS } from '../constants/theme';
import { useGift } from '../contexts/GiftContext';

export default function GiftOverlay() {
  const { pendingGift, claimAndHide } = useGift();
  const [opened, setOpened] = useState(false);

  const scale = useSharedValue(0);
  const bounce = useSharedValue(0);

  useEffect(() => {
    if (!pendingGift) {
      setOpened(false);
      scale.value = 0;
      return;
    }
    scale.value = withTiming(1, { duration: 320, easing: Easing.out(Easing.back(1.8)) });
    bounce.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 500, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 500, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );
  }, [pendingGift?.id]);

  const giftStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }, { translateY: -bounce.value * 6 }],
  }));

  if (!pendingGift) return null;

  return (
    <View style={styles.overlay}>
      <View style={styles.backdrop} />

      {!opened ? (
        <Pressable style={styles.giftWrap} onPress={() => setOpened(true)}>
          <Animated.View style={giftStyle}>
            <Ionicons name="gift" size={96} color="#FFB627" />
          </Animated.View>
          <Text style={styles.hintText}>You've got a gift! Tap to open</Text>
        </Pressable>
      ) : (
        <View style={styles.cardWrap}>
          <ScratchCard credits={pendingGift.credits} onComplete={claimAndHide} />
        </View>
      )}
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
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.65)',
  },
  giftWrap: {
    alignItems: 'center',
    gap: 18,
  },
  hintText: {
    fontFamily: FONTS.semiBold,
    fontSize: 15,
    color: '#ffffff',
  },
  cardWrap: {
    padding: 14,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: COLORS.bgElevated2,
    borderWidth: 1,
    borderColor: COLORS.glassBorder2,
  },
});
