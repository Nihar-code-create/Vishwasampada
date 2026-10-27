import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient as SvgGradient, Stop, Path } from 'react-native-svg';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
  interpolate,
  Extrapolation,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../constants/theme';
import { BOTTOM_ITEMS } from '../constants/menu';
import { useNotifications } from '../contexts/NotificationsContext';

const HOME_INDEX = BOTTOM_ITEMS.findIndex((item) => item.key === 'home');
const BAR_HEIGHT = 66;
const RADIUS = 26;
// Sits fully inside the bar at rest, vertically centered — not poking
// above the top edge at all.
const BALL_SIZE = 54;
const BALL_REST_TOP = Math.round((BAR_HEIGHT - BALL_SIZE) / 2);
const JUMP_HEIGHT = 22;
const BALL_MOVE_MS = 400;
// How far the bar's own top edge dips down around the active icon, and how
// wide that dip is — sized so a rim of it still shows past the ball's own
// radius, reading as the surface bending inward around the ball rather
// than a separate patch sitting on top of it.
const NOTCH_HALF_WIDTH = Math.round(BALL_SIZE * 0.66);
const NOTCH_DEPTH = Math.round(BALL_SIZE * 0.58);
const AnimatedPath = Animated.createAnimatedComponent(Path);

// Where the dip currently sits, clamped to the bar's own bounds.
function notchBounds(width, notchCx, notchHalfWidth) {
  'worklet';
  const cx = Math.max(0, Math.min(width, notchCx));
  const nw = Math.max(0, Math.min(notchHalfWidth, cx, width - cx));
  return { left: cx - nw, right: cx + nw };
}

// The bar's own fill silhouette, in one closed path: flat along the top
// edge except where it bends down into the dip (two tangent-matched cubic
// beziers, so the curve is smooth both where it leaves the flat edge and
// at its own lowest point), then straight down the sides and across the
// bottom. This fills the bar everywhere *except* the thin crescent above
// the dip — that sliver is left open so the plain blur underneath (no
// tint) shows through there, reading as the surface bending inward rather
// than a tinted patch sitting on top of a flat bar.
function buildBarPath(width, height, notchCx, notchHalfWidth, notchDepth) {
  'worklet';
  const { left, right } = notchBounds(width, notchCx, notchHalfWidth);
  const half = (right - left) / 2;
  if (half <= 0.5 || notchDepth <= 0.5) {
    return `M 0 0 L ${width} 0 L ${width} ${height} L 0 ${height} Z`;
  }
  return [
    `M 0 0`,
    `L ${left} 0`,
    `C ${left + half * 0.56} 0 ${left + half - half * 0.3} ${notchDepth} ${left + half} ${notchDepth}`,
    `C ${left + half + half * 0.3} ${notchDepth} ${right - half * 0.56} 0 ${right} 0`,
    `L ${width} 0`,
    `L ${width} ${height}`,
    `L 0 ${height}`,
    `Z`,
  ].join(' ');
}

// `hidden` is true for whichever slot the ball is currently docked on —
// that item's icon now shows inside the ball itself instead, so the row
// stays empty under it rather than showing the icon twice.
function BarIcon({ item, onPress, showDot, hidden }) {
  return (
    <Pressable onPress={onPress} style={styles.slot} hitSlop={8}>
      <View>
        {!hidden && <Ionicons name={item.icon} size={22} color="rgba(255,255,255,0.85)" />}
        {showDot && !hidden && <View style={styles.dot} />}
      </View>
    </Pressable>
  );
}

// The dark-glass nav bar, icon-only, with the jumping-ball indicator.
export default function BottomBar({ activePage, onNavigate }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { unreadCount } = useNotifications();
  const [barWidth, setBarWidth] = useState(width);
  const slotCount = BOTTOM_ITEMS.length;

  const matchedIndex = BOTTOM_ITEMS.findIndex((item) => item.key === activePage);
  const initialIndex = matchedIndex === -1 ? HOME_INDEX : matchedIndex;

  const [displayedActive, setDisplayedActive] = useState(initialIndex);
  // True for the whole flight, false once landed — the ball shows its
  // destination's icon only while docked (see pin reference: a plain blob
  // mid-air, the icon fading in right as it lands).
  const [jumping, setJumping] = useState(false);

  const slotCenter = (index) => ((index + 0.5) / slotCount) * barWidth;

  const ballX = useSharedValue(slotCenter(initialIndex) - BALL_SIZE / 2);
  const ballArc = useSharedValue(0);

  useEffect(() => {
    ballX.value = slotCenter(displayedActive) - BALL_SIZE / 2;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [barWidth]);

  const jumpTo = (index, onLanded) => {
    setJumping(true);
    const targetX = slotCenter(index) - BALL_SIZE / 2;
    ballX.value = withTiming(
      targetX,
      { duration: BALL_MOVE_MS, easing: Easing.out(Easing.cubic) },
      (finished) => {
        if (finished) {
          runOnJS(setDisplayedActive)(index);
          runOnJS(setJumping)(false);
          if (onLanded) runOnJS(onLanded)();
        }
      }
    );
    ballArc.value = withSequence(
      withTiming(-JUMP_HEIGHT, { duration: 160, easing: Easing.out(Easing.quad) }),
      withTiming(2, { duration: 130, easing: Easing.in(Easing.quad) }),
      withTiming(0, { duration: 110, easing: Easing.out(Easing.quad) })
    );
  };

  useEffect(() => {
    if (matchedIndex !== -1 && matchedIndex !== displayedActive) {
      jumpTo(matchedIndex);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePage]);

  const selectItem = (index) => {
    if (index === displayedActive) {
      onNavigate?.(BOTTOM_ITEMS[index].key);
      return;
    }
    jumpTo(index, () => onNavigate?.(BOTTOM_ITEMS[index].key));
  };

  const ballStyle = useAnimatedStyle(() => {
    const squash = interpolate(ballArc.value, [-JUMP_HEIGHT, 0], [1.22, 1], Extrapolation.CLAMP);
    return {
      transform: [
        { translateX: ballX.value },
        { translateY: ballArc.value },
        { scaleX: 2 - squash },
        { scaleY: squash },
      ],
    };
  });

  const notchHalfWidth = Math.min(NOTCH_HALF_WIDTH, (barWidth / slotCount) * 0.42);

  const barPathProps = useAnimatedProps(() => ({
    d: buildBarPath(barWidth, BAR_HEIGHT, ballX.value + BALL_SIZE / 2, notchHalfWidth, NOTCH_DEPTH),
  }));

  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(16, insets.bottom) }]}>
      {/* stage is the shared coordinate space for the bar, the ball and the
          icon row — all size themselves off its own measured width, so a
          slot's center lines up exactly the same way for each of them. */}
      <View style={styles.stage} onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}>
        {/* One single surface for the whole bar: a plain blur underneath,
            with the dark glass tint drawn as one shape on top whose own
            outline dips inward around the ball — not a separate patch, the
            bar's own top edge bending in. */}
        <View style={[styles.bar, { width: barWidth }]}>
          <BlurView intensity={35} tint="dark" style={StyleSheet.absoluteFill} />
          <Svg width={barWidth} height={BAR_HEIGHT} style={StyleSheet.absoluteFill}>
            <Defs>
              <SvgGradient id="barFill" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={COLORS.glassDarkTop} />
                <Stop offset="1" stopColor={COLORS.glassDarkBottom} />
              </SvgGradient>
            </Defs>
            <AnimatedPath animatedProps={barPathProps} fill="url(#barFill)" />
          </Svg>
        </View>

        {/* Ball and icon row sit on top of the bar. The ball shows its
            destination's icon once it's docked; the row's own icon for that
            slot is hidden underneath it (see BarIcon). */}
        <Animated.View style={[styles.ball, ballStyle]} pointerEvents="none">
          <View style={styles.ballFill}>
            {!jumping && <Ionicons name={BOTTOM_ITEMS[displayedActive].icon} size={24} color={COLORS.white} />}
          </View>
        </Animated.View>

        <View style={styles.row}>
          {BOTTOM_ITEMS.map((item, index) => (
            <BarIcon
              key={item.key}
              item={item}
              onPress={() => selectItem(index)}
              showDot={item.key === 'notifications' && unreadCount > 0}
              hidden={!jumping && index === displayedActive}
            />
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  stage: {
    height: BAR_HEIGHT,
  },
  bar: {
    position: 'absolute',
    left: 0,
    top: 0,
    height: BAR_HEIGHT,
    borderRadius: RADIUS,
    overflow: 'hidden',
  },
  row: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: BAR_HEIGHT,
    flexDirection: 'row',
  },
  slot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    height: '100%',
  },
  ball: {
    position: 'absolute',
    left: 0,
    top: BALL_REST_TOP,
    width: BALL_SIZE,
    height: BALL_SIZE,
    borderRadius: BALL_SIZE / 2,
    overflow: 'hidden',
  },
  ballFill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.crimson,
  },
  dot: {
    position: 'absolute',
    top: -3,
    right: -5,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: COLORS.crimson,
    borderWidth: 1,
    borderColor: COLORS.plum,
  },
});
