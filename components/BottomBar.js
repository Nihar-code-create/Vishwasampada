import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  runOnJS,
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
const BALL_SIZE = 48;
const BALL_REST_TOP = Math.round((BAR_HEIGHT - BALL_SIZE) / 2);
const JUMP_HEIGHT = 22;
const BALL_MOVE_MS = 400;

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

// The dark nav bar, icon-only, with the jumping-ball indicator. Used to
// draw its own fill as an SVG gradient path (with a "notch" dipping inward
// around the ball) — react-native-svg's gradient path rendering turned out
// to be unreliable on Android in a production build, sometimes painting a
// flat white rectangle over the whole bar instead of the dark fill, so the
// bar is now a single plain solid-colour View. The dip-around-the-ball
// detail is gone with it; the ball still visibly floats on top either way.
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

  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(16, insets.bottom) }]}>
      {/* stage is the shared coordinate space for the bar, the ball and the
          icon row — all size themselves off its own measured width, so a
          slot's center lines up exactly the same way for each of them. */}
      <View style={styles.stage} onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}>
        <View style={[styles.bar, { width: barWidth }]} />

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
    backgroundColor: COLORS.bgElevated2,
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
