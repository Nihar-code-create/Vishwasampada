import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

const SPRING_CONFIG = { damping: 22, stiffness: 260, mass: 0.7 };

function metricsFor(rect, orientation) {
  const length = orientation === 'h' ? rect.w : rect.h;
  const thickness = orientation === 'h' ? rect.h : rect.w;
  const centerX = rect.x + rect.w / 2;
  const centerY = rect.y + rect.h / 2;
  const angle = orientation === 'h' ? 0 : 90;
  return { length, thickness, centerX, centerY, angle };
}

const MatchstickPiece = forwardRef(function MatchstickPiece(
  { rect, orientation, invalid, onRelease },
  ref
) {
  const initial = metricsFor(rect, orientation);

  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const length = useSharedValue(initial.length);
  const thickness = useSharedValue(initial.thickness);
  const rotate = useSharedValue(initial.angle);
  const prev = useRef({ rect, orientation, ...initial });

  useEffect(() => {
    const before = prev.current;
    const next = metricsFor(rect, orientation);
    if (before.centerX !== next.centerX || before.centerY !== next.centerY || before.orientation !== orientation) {
      translateX.value = translateX.value + (before.centerX - next.centerX);
      translateY.value = translateY.value + (before.centerY - next.centerY);
      translateX.value = withSpring(0, SPRING_CONFIG);
      translateY.value = withSpring(0, SPRING_CONFIG);
      length.value = withSpring(next.length, SPRING_CONFIG);
      thickness.value = withSpring(next.thickness, SPRING_CONFIG);
      rotate.value = withSpring(next.angle, SPRING_CONFIG);
      prev.current = { rect, orientation, ...next };
    }
  }, [rect.x, rect.y, rect.w, rect.h, orientation, translateX, translateY, length, thickness, rotate]);

  useImperativeHandle(ref, () => ({
    springBack: () => {
      translateX.value = withSpring(0, SPRING_CONFIG);
      translateY.value = withSpring(0, SPRING_CONFIG);
    },
  }));

  const pan = Gesture.Pan()
    .onUpdate((e) => {
      translateX.value = e.translationX;
      translateY.value = e.translationY;
    })
    .onEnd((e) => {
      runOnJS(onRelease)(e.translationX, e.translationY);
    });

  const animatedStyle = useAnimatedStyle(() => ({
    left: initial.centerX - length.value / 2,
    top: initial.centerY - thickness.value / 2,
    width: length.value,
    height: thickness.value,
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { rotateZ: `${rotate.value}deg` },
    ],
  }));

  const headSize = Math.round(initial.thickness * 1.5);
  const headStyle = {
    width: headSize,
    height: headSize,
    right: -headSize * 0.3,
    top: (initial.thickness - headSize) / 2,
  };

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        style={[styles.stick, invalid && styles.stickInvalid, animatedStyle]}
      >
        <View style={[styles.head, headStyle, invalid && styles.headInvalid]} />
      </Animated.View>
    </GestureDetector>
  );
});

export default MatchstickPiece;

const styles = StyleSheet.create({
  stick: {
    position: 'absolute',
    backgroundColor: '#f1e2c2',
    borderRadius: 3,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.18)',
    zIndex: 2,
  },
  stickInvalid: {
    backgroundColor: '#f3c9c2',
    borderColor: 'rgba(185,28,28,0.4)',
  },
  head: {
    position: 'absolute',
    backgroundColor: '#c1440e',
    borderRadius: 999,
  },
  headInvalid: {
    backgroundColor: '#b91c1c',
  },
});
