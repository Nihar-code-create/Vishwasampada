import { useEffect } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Path,
  Pattern,
  RadialGradient as SvgRadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { COLORS } from '../constants/theme';

// The redesign's saturated field: a crimson/rose radial base, a white kolam
// line pattern at 13% over it, and three softly-blurred light sources
// drifting slowly behind the glass tiles — approximated with radial-gradient
// discs (a real CSS blur filter isn't available on native Views) exactly the
// way the app's previous FluidBackground did.
function GlowOrb({ width, height, size, color, startCorner, rangeXFactor, rangeYFactor, durationX, durationY, gradientId }) {
  const radius = size / 2;
  const baseLeft = (width - size) / 2;
  const baseTop = (height - size) / 2;
  const rangeX = width * rangeXFactor;
  const rangeY = height * rangeYFactor;

  const tx = useSharedValue(startCorner.x * rangeX);
  const ty = useSharedValue(startCorner.y * rangeY);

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rangeX, rangeY]);

  const orbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }],
  }));

  return (
    <Animated.View
      style={[{ position: 'absolute', left: baseLeft, top: baseTop, width: size, height: size }, orbStyle]}
    >
      <Svg width={size} height={size}>
        <Defs>
          <SvgRadialGradient id={gradientId} cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor={color} stopOpacity={0.85} />
            <Stop offset="70%" stopColor={color} stopOpacity={0.35} />
            <Stop offset="100%" stopColor={color} stopOpacity={0} />
          </SvgRadialGradient>
        </Defs>
        <Circle cx={radius} cy={radius} r={radius} fill={`url(#${gradientId})`} />
      </Svg>
    </Animated.View>
  );
}

export default function FluidGlassBackground() {
  const { width, height } = useWindowDimensions();

  return (
    <View style={styles.container} pointerEvents="none">
      <Svg style={StyleSheet.absoluteFill}>
        <Defs>
          <SvgRadialGradient id="field" cx="8%" cy="0%" r="100%">
            <Stop offset="0%" stopColor={COLORS.rose} />
            <Stop offset="34%" stopColor={COLORS.crimson} />
            <Stop offset="68%" stopColor="#A50F44" />
            <Stop offset="100%" stopColor={COLORS.deepMaroon} />
          </SvgRadialGradient>
          <Pattern id="kolam2" width={120} height={120} patternUnits="userSpaceOnUse">
            <Circle cx={30} cy={30} r={2.2} fill="#fff" opacity={0.13} />
            <Circle cx={90} cy={30} r={2.2} fill="#fff" opacity={0.13} />
            <Circle cx={30} cy={90} r={2.2} fill="#fff" opacity={0.13} />
            <Circle cx={90} cy={90} r={2.2} fill="#fff" opacity={0.13} />
            <Circle cx={60} cy={60} r={2.2} fill="#fff" opacity={0.13} />
            <Path d="M30 8 Q52 30 30 52 Q8 30 30 8Z" stroke="#fff" strokeWidth={1} fill="none" opacity={0.13} />
            <Path d="M90 68 Q112 90 90 112 Q68 90 90 68Z" stroke="#fff" strokeWidth={1} fill="none" opacity={0.13} />
            <Path d="M60 30 Q60 60 30 60" stroke="#fff" strokeWidth={1} fill="none" opacity={0.13} />
            <Path d="M60 30 Q60 60 90 60" stroke="#fff" strokeWidth={1} fill="none" opacity={0.13} />
            <Path d="M60 90 Q60 60 30 60" stroke="#fff" strokeWidth={1} fill="none" opacity={0.13} />
            <Path d="M60 90 Q60 60 90 60" stroke="#fff" strokeWidth={1} fill="none" opacity={0.13} />
            <Path d="M0 60 Q15 45 30 60" stroke="#fff" strokeWidth={1} fill="none" opacity={0.13} />
            <Path d="M90 60 Q105 45 120 60" stroke="#fff" strokeWidth={1} fill="none" opacity={0.13} />
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#field)" />
        <Rect width="100%" height="100%" fill="url(#kolam2)" />
      </Svg>

      <GlowOrb
        width={width}
        height={height}
        size={width * 0.85}
        color={COLORS.saffron}
        gradientId="orbSaffron"
        startCorner={{ x: -1, y: -0.6 }}
        rangeXFactor={0.3}
        rangeYFactor={0.18}
        durationX={16000}
        durationY={16000}
      />
      <GlowOrb
        width={width}
        height={height}
        size={width * 0.75}
        color={COLORS.violet}
        gradientId="orbViolet"
        startCorner={{ x: 1, y: -1 }}
        rangeXFactor={0.26}
        rangeYFactor={0.16}
        durationX={20000}
        durationY={20000}
      />
      <GlowOrb
        width={width}
        height={height}
        size={width * 0.65}
        color={COLORS.jade}
        gradientId="orbJade"
        startCorner={{ x: -0.6, y: 1 }}
        rangeXFactor={0.22}
        rangeYFactor={0.14}
        durationX={24000}
        durationY={24000}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: COLORS.deepMaroon,
    overflow: 'hidden',
  },
});
