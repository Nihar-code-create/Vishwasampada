import { Pressable, StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useEffect } from 'react';
import { COLORS } from '../constants/theme';

const TRACK_WIDTH = 46;
const TRACK_HEIGHT = 26;
const THUMB_SIZE = 20;
const THUMB_INSET = (TRACK_HEIGHT - THUMB_SIZE) / 2;
const THUMB_TRAVEL = TRACK_WIDTH - THUMB_SIZE - THUMB_INSET * 2;

// A themed on/off pill switch — this app has no native Switch anywhere
// (every existing "feature enabled" row swaps a whole button's label
// instead), so this is the one reusable toggle for the new notification
// settings rows.
export default function CapsuleToggle({ value, onValueChange, disabled = false }) {
  const progress = useSharedValue(value ? 1 : 0);

  useEffect(() => {
    progress.value = withTiming(value ? 1 : 0, { duration: 180 });
  }, [value, progress]);

  const trackStyle = useAnimatedStyle(() => ({
    backgroundColor: progress.value > 0.5 ? COLORS.textAccent : 'rgba(0,0,0,0.18)',
  }));

  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: THUMB_INSET + progress.value * THUMB_TRAVEL }],
  }));

  return (
    <Pressable
      disabled={disabled}
      onPress={() => onValueChange?.(!value)}
      hitSlop={8}
      style={disabled && styles.disabled}
    >
      <Animated.View style={[styles.track, trackStyle]}>
        <Animated.View style={[styles.thumb, thumbStyle]} />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: {
    width: TRACK_WIDTH,
    height: TRACK_HEIGHT,
    borderRadius: TRACK_HEIGHT / 2,
    justifyContent: 'center',
  },
  thumb: {
    position: 'absolute',
    left: 0,
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    backgroundColor: '#ffffff',
  },
  disabled: {
    opacity: 0.4,
  },
});
