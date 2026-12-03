import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Mask, Rect, Stop } from 'react-native-svg';
import { FONTS } from '../constants/theme';

const CARD_WIDTH = 260;
const CARD_HEIGHT = 150;
const SCRATCH_RADIUS = 22;
const GRID_COLS = 10;
const GRID_ROWS = 6;
const REVEAL_THRESHOLD = 0.45;
const MAX_POINTS = 220;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

// A "real" scratch interaction (not just tap-to-reveal): the foil only
// fades away once the user has actually swept a grid of cells across the
// card, tracked in a ref so the drag doesn't re-render on every touch
// sample — only the growing point list (for drawing) and the threshold
// crossing (for the reveal) cause a re-render.
export default function ScratchCard({ credits, onComplete }) {
  const [points, setPoints] = useState([]);
  const [revealed, setRevealed] = useState(false);
  const scratchedCells = useRef(new Set());
  const foilOpacity = useSharedValue(1);

  const addPoint = (x, y) => {
    if (revealed) return;

    setPoints((prev) => {
      const last = prev[prev.length - 1];
      if (last && Math.hypot(last.x - x, last.y - y) < 6) return prev;
      const next = [...prev, { x, y }];
      return next.length > MAX_POINTS ? next.slice(next.length - MAX_POINTS) : next;
    });

    const col = clamp(Math.floor((x / CARD_WIDTH) * GRID_COLS), 0, GRID_COLS - 1);
    const row = clamp(Math.floor((y / CARD_HEIGHT) * GRID_ROWS), 0, GRID_ROWS - 1);
    scratchedCells.current.add(`${row}-${col}`);

    const ratio = scratchedCells.current.size / (GRID_COLS * GRID_ROWS);
    if (ratio >= REVEAL_THRESHOLD) {
      setRevealed(true);
      foilOpacity.value = withTiming(0, { duration: 400 });
    }
  };

  const pan = Gesture.Pan()
    .onBegin((e) => runOnJS(addPoint)(e.x, e.y))
    .onUpdate((e) => runOnJS(addPoint)(e.x, e.y));

  const foilStyle = useAnimatedStyle(() => ({ opacity: foilOpacity.value }));

  return (
    <View style={styles.card}>
      <View style={[StyleSheet.absoluteFill, styles.revealedContent]}>
        <Text style={styles.revealedEmoji}>🎉</Text>
        <Text style={styles.revealedText}>
          You got {credits} {credits === 1 ? 'credit' : 'credits'} for Career Planner!
        </Text>
        {revealed && (
          <Pressable style={styles.okButton} onPress={onComplete}>
            <Text style={styles.okButtonText}>OK</Text>
          </Pressable>
        )}
      </View>

      <GestureDetector gesture={pan}>
        <Animated.View style={[StyleSheet.absoluteFill, foilStyle]} pointerEvents={revealed ? 'none' : 'auto'}>
          <Svg width={CARD_WIDTH} height={CARD_HEIGHT}>
            <Defs>
              <LinearGradient id="foilGrad" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#d8dde3" />
                <Stop offset="0.5" stopColor="#f4f6f8" />
                <Stop offset="1" stopColor="#b9c0c9" />
              </LinearGradient>
              <Mask id="scratchMask">
                <Rect x={0} y={0} width={CARD_WIDTH} height={CARD_HEIGHT} fill="white" />
                {points.map((p, i) => (
                  <Circle key={i} cx={p.x} cy={p.y} r={SCRATCH_RADIUS} fill="black" />
                ))}
              </Mask>
            </Defs>
            <Rect x={0} y={0} width={CARD_WIDTH} height={CARD_HEIGHT} fill="url(#foilGrad)" mask="url(#scratchMask)" />
          </Svg>
          <Text style={styles.scratchHint}>Scratch me!</Text>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    borderRadius: 18,
    overflow: 'hidden',
  },
  revealedContent: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFF3F6',
    gap: 6,
    paddingHorizontal: 16,
  },
  revealedEmoji: {
    fontSize: 32,
  },
  revealedText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    textAlign: 'center',
    color: '#2A0D1A',
  },
  okButton: {
    marginTop: 4,
    paddingHorizontal: 28,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#FF4D7E',
  },
  okButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#ffffff',
  },
  scratchHint: {
    position: 'absolute',
    top: CARD_HEIGHT / 2 - 10,
    width: CARD_WIDTH,
    textAlign: 'center',
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: 'rgba(0,0,0,0.5)',
  },
});
