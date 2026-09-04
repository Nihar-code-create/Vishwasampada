import { useEffect } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Defs, RadialGradient, Stop, Circle } from 'react-native-svg';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

// Warm gold (the app's own accent, echoed from the foundation's logo and the
// gold indicator elsewhere in the UI) as the dominant glow, with a quieter
// emerald echo of the logo's green ring drifting from the opposite corner.
const GOLD_STOPS = [
  { offset: '0%', color: '#fff6df', opacity: 0.95 },
  { offset: '24%', color: '#f3d98b', opacity: 0.75 },
  { offset: '52%', color: '#d4af37', opacity: 0.45 },
  { offset: '80%', color: '#8a6a1c', opacity: 0.18 },
  { offset: '100%', color: '#8a6a1c', opacity: 0 },
];

const GREEN_STOPS = [
  { offset: '0%', color: '#eafbef', opacity: 0.7 },
  { offset: '25%', color: '#7fd858', opacity: 0.48 },
  { offset: '55%', color: '#3c9a3f', opacity: 0.28 },
  { offset: '80%', color: '#1f5c26', opacity: 0.1 },
  { offset: '100%', color: '#1f5c26', opacity: 0 },
];

function GlowOrb({
  width,
  height,
  sizeFactor,
  stops,
  gradientId,
  rangeXFactor,
  rangeYFactor,
  durationX,
  durationY,
  scaleDuration,
  maxScale,
  startCorner,
}) {
  const orbSize = Math.max(width, height) * sizeFactor;
  const radius = orbSize / 2;
  const baseLeft = (width - orbSize) / 2;
  const baseTop = (height - orbSize) / 2;
  const rangeX = width * rangeXFactor;
  const rangeY = height * rangeYFactor;

  const tx = useSharedValue(startCorner.x * rangeX);
  const ty = useSharedValue(startCorner.y * rangeY);
  const scale = useSharedValue(1);

  useEffect(() => {
    tx.value = startCorner.x * rangeX;
    ty.value = startCorner.y * rangeY;
    tx.value = withRepeat(
      withTiming(-startCorner.x * rangeX, { duration: durationX, easing: Easing.inOut(Easing.sin) }),
      -1,
      true
    );
    ty.value = withRepeat(
      withTiming(-startCorner.y * rangeY, { duration: durationY, easing: Easing.inOut(Easing.sin) }),
      -1,
      true
    );
    scale.value = withRepeat(
      withTiming(maxScale, { duration: scaleDuration, easing: Easing.inOut(Easing.sin) }),
      -1,
      true
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rangeX, rangeY]);

  const orbStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: tx.value },
      { translateY: ty.value },
      { scale: scale.value },
    ],
  }));

  return (
    <Animated.View
      style={[
        { position: 'absolute', left: baseLeft, top: baseTop, width: orbSize, height: orbSize },
        orbStyle,
      ]}
    >
      <Svg width={orbSize} height={orbSize}>
        <Defs>
          <RadialGradient id={gradientId} cx="50%" cy="50%" r="50%">
            {stops.map((s) => (
              <Stop key={s.offset} offset={s.offset} stopColor={s.color} stopOpacity={s.opacity} />
            ))}
          </RadialGradient>
        </Defs>
        <Circle cx={radius} cy={radius} r={radius} fill={`url(#${gradientId})`} />
      </Svg>
    </Animated.View>
  );
}

export default function FluidBackground() {
  const { width, height } = useWindowDimensions();

  return (
    <View style={styles.container} pointerEvents="none">
      <GlowOrb
        width={width}
        height={height}
        sizeFactor={1.15}
        stops={GOLD_STOPS}
        gradientId="goldGlow"
        rangeXFactor={0.42}
        rangeYFactor={0.4}
        durationX={11000}
        durationY={15500}
        scaleDuration={7000}
        maxScale={1.14}
        startCorner={{ x: -1, y: -1 }}
      />
      <GlowOrb
        width={width}
        height={height}
        sizeFactor={0.85}
        stops={GREEN_STOPS}
        gradientId="greenGlow"
        rangeXFactor={0.38}
        rangeYFactor={0.36}
        durationX={13000}
        durationY={9500}
        scaleDuration={8600}
        maxScale={1.2}
        startCorner={{ x: 1, y: 1 }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#000000',
    overflow: 'hidden',
  },
});
