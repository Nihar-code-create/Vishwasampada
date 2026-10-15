import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { BlurView } from 'expo-blur';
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
const RADIUS = 26;
const BALL_SIZE = 50;
const JUMP_HEIGHT = 22;
const NOTCH_DEPTH = 18;
const BALL_MOVE_MS = 400;

// The bar's own bend-to-a-cradle notch — it dips into a smooth notch
// centered on notchCx wherever the ball currently sits.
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
          color={isActive ? COLORS.ink : 'rgba(255,255,255,0.85)'}
        />
        {showDot && <View style={styles.dot} />}
      </View>
    </Pressable>
  );
}

// The dark-glass nav bar, icon-only, with the jumping-ball indicator: the
// bar bends into a cradle notch and a mango-to-saffron ball arcs across to
// it on every tab change.
export default function BottomBar({ activePage, onNavigate }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { unreadCount } = useNotifications();
  const [barWidth, setBarWidth] = useState(width);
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

  const notchHalfWidth = Math.min(BALL_SIZE * 0.72, (barWidth / slotCount) * 0.42);

  const barAnimatedProps = useAnimatedProps(() => ({
    d: buildBarPath(barWidth, BAR_HEIGHT, RADIUS, ballX.value + BALL_SIZE / 2, notchHalfWidth, notchDepth.value),
  }));

  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(16, insets.bottom) }]}>
      <View style={styles.barBox} onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}>
        <BlurView intensity={35} tint="dark" style={StyleSheet.absoluteFill} />
        <Svg width={barWidth} height={BAR_HEIGHT} style={StyleSheet.absoluteFill}>
          <Defs>
            <SvgGradient id="barFill" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={COLORS.glassDarkTop} />
              <Stop offset="1" stopColor={COLORS.glassDarkBottom} />
            </SvgGradient>
          </Defs>
          <AnimatedPath animatedProps={barAnimatedProps} fill="url(#barFill)" stroke={COLORS.glassDarkBorder} strokeWidth={1} />
        </Svg>

        {/* Ball sits behind the icon row so the active icon always draws on
            top of it, docked down into the bar's notch. */}
        <Animated.View style={[styles.ball, ballStyle]} pointerEvents="none">
          <LinearGradient
            colors={[COLORS.mango, COLORS.saffron]}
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
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  barBox: {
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
    top: (BAR_HEIGHT - BALL_SIZE) / 2,
    width: BALL_SIZE,
    height: BALL_SIZE,
    borderRadius: BALL_SIZE / 2,
    overflow: 'hidden',
    shadowColor: COLORS.mango,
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
    backgroundColor: COLORS.crimson,
    borderWidth: 1,
    borderColor: COLORS.plum,
  },
});
