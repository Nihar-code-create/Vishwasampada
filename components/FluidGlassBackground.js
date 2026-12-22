import { useEffect, useMemo } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Line } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { COLORS } from '../constants/theme';

// Theme v3's "brushed satin" field, matching the website's SatinBackground:
// a solid near-black base, a near-invisible diagonal grain (a
// repeating-linear-gradient(104deg, ...) in CSS), a soft sheen rising from
// the lower-left corner, and one slow accent-coloured glow drifting across
// the whole thing on its own animated layer.
//
// The grain is drawn as individually-positioned <Line> elements rather
// than an SVG `Pattern`/`patternTransform` or a rotated <G>: both rely on
// transform-origin semantics that render inconsistently across
// react-native-svg's different backends (web/Hermes/Android) — in
// practice the rotation sometimes pivots around the wrong point, leaving
// the grain visible only in one corner instead of across the whole
// screen. Pre-computing each line's own (x1,y1)-(x2,y2) in plain screen
// coordinates has no transform to get wrong: every line is just drawn
// where it's told to, on every platform.
//
// The glow and sheen washes used to be react-native-svg <RadialGradient>
// fills — on Android, in a production (non-Expo-Go) build, those rendered
// far more opaque than their stop opacities said (a near-invisible 5%
// white sheen came out as a solid white wash in the lower-left corner,
// which is exactly the bug this was rewritten to fix). expo-linear-gradient
// renders through a completely different native path and is already used
// everywhere else in this app (every gradient button fill) without that
// problem, so both washes are now plain LinearGradient Views instead —
// linear rather than radial, but close enough for a soft ambient wash, and
// it can't silently turn opaque the way the SVG version did.
const STRIPE_PERIOD = 5;
const STRIPE_ANGLE_DEG = 104;

export default function FluidGlassBackground() {
  const { width, height } = useWindowDimensions();
  const diagonal = Math.sqrt(width * width + height * height);

  // CSS gradient-angle convention: 0deg points up, increasing clockwise.
  // The grain direction vector is (sin θ, -cos θ); each stripe line runs
  // perpendicular to that, spaced STRIPE_PERIOD apart along it, and is
  // drawn long enough (the screen's own diagonal) to cross the viewport
  // at any angle without ever falling short of an edge.
  const stripeLines = useMemo(() => {
    const theta = (STRIPE_ANGLE_DEG * Math.PI) / 180;
    const dx = Math.sin(theta);
    const dy = -Math.cos(theta);
    const perpX = -dy;
    const perpY = dx;
    const cx = width / 2;
    const cy = height / 2;
    const half = diagonal; // overshoot on both ends, well past any corner
    const count = Math.ceil(diagonal / STRIPE_PERIOD) + 2;
    const start = -Math.floor(count / 2);

    return Array.from({ length: count }, (_, i) => {
      const k = (start + i) * STRIPE_PERIOD;
      const px = cx + dx * k;
      const py = cy + dy * k;
      return {
        x1: px - perpX * half,
        y1: py - perpY * half,
        x2: px + perpX * half,
        y2: py + perpY * half,
      };
    });
  }, [width, height, diagonal]);

  const tx = useSharedValue(width * 0.16);
  const ty = useSharedValue(height * -0.13);

  useEffect(() => {
    // Three-leg circuit (top-right -> bottom-left -> a bowed waypoint ->
    // back) so the drift reads as a slow loop rather than a there-and-back
    // slide, matching the website's satin-drift keyframes.
    tx.value = withRepeat(
      withTiming(width * -0.16, { duration: 15_300, easing: Easing.inOut(Easing.sin) }),
      -1,
      true
    );
    ty.value = withRepeat(
      withTiming(height * 0.13, { duration: 15_300, easing: Easing.inOut(Easing.sin) }),
      -1,
      true
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height]);

  const glowStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }],
  }));

  return (
    <View style={styles.container} pointerEvents="none">
      {/* Oversized so it can travel without ever exposing an edge, same as
          the website isolating this onto its own transform-only layer. */}
      <Animated.View
        style={[
          styles.glow,
          { width: diagonal * 1.4, height: diagonal * 1.4, left: -diagonal * 0.2, top: -diagonal * 0.2 },
          glowStyle,
        ]}
      >
        <LinearGradient
          colors={[COLORS.accentSoft, 'transparent']}
          start={{ x: 0.5, y: 0.5 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>

      <LinearGradient
        colors={[COLORS.satinSheen, 'transparent']}
        start={{ x: 0, y: 1 }}
        end={{ x: 0.7, y: 0.25 }}
        style={StyleSheet.absoluteFill}
      />

      <View style={[StyleSheet.absoluteFill, { backgroundColor: COLORS.satinGrainB }]} />

      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
        {stripeLines.map((l, i) => (
          <Line key={i} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke={COLORS.satinGrainA} strokeWidth={2} />
        ))}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: COLORS.bg,
    overflow: 'hidden',
  },
  glow: {
    position: 'absolute',
  },
});
