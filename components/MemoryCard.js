import { useEffect } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

const logo = require('../assets/vishwasampada-logo.png');

export default function MemoryCard({ size, symbol, revealed, matched, disabled, onPress }) {
  const flip = useSharedValue(revealed ? 1 : 0);

  useEffect(() => {
    flip.value = withTiming(revealed ? 1 : 0, { duration: 280, easing: Easing.inOut(Easing.quad) });
  }, [revealed]);

  const containerStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: interpolate(flip.value, [0, 0.5, 1], [1, 0.05, 1], Extrapolation.CLAMP) }],
  }));

  const backStyle = useAnimatedStyle(() => ({ opacity: flip.value < 0.5 ? 1 : 0 }));
  const frontStyle = useAnimatedStyle(() => ({ opacity: flip.value >= 0.5 ? 1 : 0 }));

  if (matched) {
    return <View style={[styles.slot, { width: size, height: size }]} />;
  }

  return (
    <Pressable onPress={onPress} disabled={disabled || revealed}>
      <Animated.View style={[styles.card, { width: size, height: size }, containerStyle]}>
        <Animated.View style={[styles.face, styles.back, backStyle]}>
          <Image source={logo} style={[styles.logo, { width: size * 0.6, height: size * 0.6 }]} resizeMode="contain" />
        </Animated.View>
        <Animated.View style={[styles.face, styles.front, frontStyle]}>
          <Text style={[styles.symbol, { fontSize: size * 0.46 }]}>{symbol}</Text>
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 12,
    overflow: 'hidden',
  },
  face: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
  back: {
    backgroundColor: '#1c1408',
  },
  front: {
    backgroundColor: '#fff8e6',
  },
  logo: {
    borderRadius: 999,
  },
  symbol: {
    textAlign: 'center',
  },
  slot: {
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.08)',
    borderStyle: 'dashed',
  },
});
