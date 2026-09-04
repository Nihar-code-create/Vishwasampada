import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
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

const AnimatedPath = Animated.createAnimatedComponent(Path);

const HOME_INDEX = BOTTOM_ITEMS.findIndex((item) => item.key === 'home');
const BAR_HEIGHT = 66;
const RADIUS = 22;
const BALL_SIZE = 50;
const JUMP_HEIGHT = 22;
const NOTCH_DEPTH = 18;
// Mirrors the SideMenu rail ball: same arc/squash timings so the two jumping
// indicators in the app read as the same animation language.
const BALL_MOVE_MS = 400;

// Rounded-rect bar outline whose top edge dips into a smooth notch centered
// on notchCx — the bar "bends in" (a cradle) to follow wherever the ball sits.
// The notch's own half-width shrinks near the rounded corners rather than
// sliding notchCx away from the ball's true position, so the dip always sits
// exactly under the ball even for the outermost icons on a narrow bar.
function buildBarPath(width, height, radius, notchCx, notchHalfWidth, notchDepth) {
  'worklet';
  const r = Math.min(radius, height / 2);
  const cx = Math.max(r, Math.min(width - r, notchCx));
  const nw = Math.max(0, Math.min(notchHalfWidth, cx - r, width - r - cx));
  const left = cx - nw;
  const right = cx + nw;
  return [
    `M ${r} 0`,
    `L ${left} 0`,
    `C ${left + nw * 0.5} 0 ${cx - nw * 0.32} ${notchDepth} ${cx} ${notchDepth}`,
    `C ${cx + nw * 0.32} ${notchDepth} ${right - nw * 0.5} 0 ${right} 0`,
    `L ${width - r} 0`,
    `A ${r} ${r} 0 0 1 ${width} ${r}`,
    `L ${width} ${height - r}`,
    `A ${r} ${r} 0 0 1 ${width - r} ${height}`,
    `L ${r} ${height}`,
    `A ${r} ${r} 0 0 1 0 ${height - r}`,
    `L 0 ${r}`,
    `A ${r} ${r} 0 0 1 ${r} 0`,
    'Z',
  ].join(' ');
}

function BarIcon({ item, index, displayedActive, onPress, showDot }) {
  const isActive = index === displayedActive;
  return (
    <Pressable onPress={onPress} style={styles.slot} hitSlop={8}>
      <View>
        <Ionicons
          name={item.icon}
          size={22}
          color={isActive ? COLORS.textPrimary : 'rgba(255,255,255,0.72)'}
        />
        {showDot && <View style={styles.dot} />}
      </View>
    </Pressable>
  );
}

export default function BottomBar({ activePage, onNavigate }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { unreadCount } = useNotifications();
  const [barWidth, setBarWidth] = useState(width - 32);
  const slotCount = BOTTOM_ITEMS.length;

  const matchedIndex = BOTTOM_ITEMS.findIndex((item) => item.key === activePage);
  const initialIndex = matchedIndex === -1 ? HOME_INDEX : matchedIndex;

  const [displayedActive, setDisplayedActive] = useState(initialIndex);

  const slotCenter = (index) => ((index + 0.5) / slotCount) * barWidth;

  const ballX = useSharedValue(slotCenter(initialIndex) - BALL_SIZE / 2);
  const ballArc = useSharedValue(0);
  const notchDepth = useSharedValue(NOTCH_DEPTH * 0.55);

  useEffect(() => {
    ballX.value = slotCenter(displayedActive) - BALL_SIZE / 2;
    // Only re-run when the measured width changes; displayedActive is
    // intentionally excluded so this doesn't fight the jump animation below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [barWidth]);

  const jumpTo = (index, onLanded) => {
    const targetX = slotCenter(index) - BALL_SIZE / 2;
    ballX.value = withTiming(
      targetX,
      { duration: BALL_MOVE_MS, easing: Easing.out(Easing.cubic) },
      (finished) => {
        if (finished) {
          runOnJS(setDisplayedActive)(index);
          if (onLanded) runOnJS(onLanded)();
        }
      }
    );
    // The ball hops up out of its cradle, arcs across, and drops back down
    // fully into the notch at the new icon.
    ballArc.value = withSequence(
      withTiming(-JUMP_HEIGHT, { duration: 160, easing: Easing.out(Easing.quad) }),
      withTiming(2, { duration: 130, easing: Easing.in(Easing.quad) }),
      withTiming(0, { duration: 110, easing: Easing.out(Easing.quad) })
    );
    notchDepth.value = withSequence(
      withTiming(NOTCH_DEPTH, { duration: 220, easing: Easing.out(Easing.quad) }),
      withTiming(NOTCH_DEPTH, { duration: Math.max(BALL_MOVE_MS - 320, 0) }),
      withTiming(NOTCH_DEPTH * 0.55, { duration: 100 })
    );
  };

  useEffect(() => {
    if (matchedIndex !== -1 && matchedIndex !== displayedActive) {
      jumpTo(matchedIndex);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePage]);

  useEffect(() => {
    // Keep the resting cradle under whichever icon is active after a resize.
    notchDepth.value = withTiming(NOTCH_DEPTH * 0.55, { duration: 200 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [barWidth]);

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

  // Cap the notch width to a slice of each slot so it can't bleed into a
  // neighboring icon on narrower bars now that there are five slots.
  const notchHalfWidth = Math.min(BALL_SIZE * 0.72, (barWidth / slotCount) * 0.42);

  const barAnimatedProps = useAnimatedProps(() => ({
    d: buildBarPath(barWidth, BAR_HEIGHT, RADIUS, ballX.value + BALL_SIZE / 2, notchHalfWidth, notchDepth.value),
  }));

  return (
    <View style={[styles.wrap, { paddingBottom: insets.bottom + 10 }]} pointerEvents="box-none">
      <View style={styles.barBox} onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}>
        {/* A static blur backdrop can't bend with the notch path — it left a
            straight seam showing through at the bend line — so the bar is a
            single translucent SVG shape instead, no separate backing layer. */}
        <Svg width={barWidth} height={BAR_HEIGHT} style={StyleSheet.absoluteFill}>
          <Defs>
            <SvgGradient id="barFill" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#2b2b3a" stopOpacity={0.62} />
              <Stop offset="1" stopColor="#15151f" stopOpacity={0.62} />
            </SvgGradient>
          </Defs>
          <AnimatedPath animatedProps={barAnimatedProps} fill="url(#barFill)" stroke={COLORS.glassBorder} strokeWidth={1.5} />
        </Svg>

        {/* Ball sits behind the icon row so the active icon always draws on
            top of it, docked down into the bar's notch rather than floating
            above the surface. */}
        <Animated.View style={[styles.ball, ballStyle]} pointerEvents="none">
          <LinearGradient
            colors={COLORS.indicator}
            start={{ x: 0.2, y: 0.2 }}
            end={{ x: 0.8, y: 0.8 }}
            style={styles.ballFill}
          />
        </Animated.View>

        <View style={styles.row}>
          {BOTTOM_ITEMS.map((item, index) => (
            <BarIcon
              key={item.key}
              item={item}
              index={index}
              displayedActive={displayedActive}
              onPress={() => selectItem(index)}
              showDot={item.key === 'notifications' && unreadCount > 0}
            />
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 0,
  },
  barBox: {
    height: BAR_HEIGHT,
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
    top: (BAR_HEIGHT - BALL_SIZE) / 2,
    width: BALL_SIZE,
    height: BALL_SIZE,
    borderRadius: BALL_SIZE / 2,
    overflow: 'hidden',
    shadowColor: '#d4af37',
    shadowOpacity: 0.6,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 8,
  },
  ballFill: {
    flex: 1,
  },
  dot: {
    position: 'absolute',
    top: -3,
    right: -5,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: '#e0393e',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.85)',
  },
});
