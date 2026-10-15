import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';
import { COLORS } from '../constants/theme';

// Redesign v2's glass tile: a translucent gradient over a native blur, a
// bright top-edge highlight, and (for light tiles) a diagonal sheen that
// sweeps through every ~6s — "fluid glass" over the saturated field. `tone`
// switches to the dark-glass recipe used for the nav bar and anything
// sitting over the brightest part of the background.
export default function GlassSurface({ children, style, contentStyle, radius = 18, tone = 'light' }) {
  const isDark = tone === 'dark';
  const sheenX = useSharedValue(-1);

  useEffect(() => {
    if (isDark) return undefined;
    sheenX.value = withRepeat(withDelay(1500, withTiming(1, { duration: 900, easing: Easing.inOut(Easing.cubic) })), -1, false);
    return undefined;
  }, [isDark, sheenX]);

  const sheenStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: sheenX.value * 220 }, { rotate: '8deg' }],
  }));

  return (
    <View style={[{ borderRadius: radius, overflow: 'hidden' }, style]}>
      <BlurView intensity={isDark ? 30 : 50} tint={isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
      <LinearGradient
        colors={isDark ? [COLORS.glassDarkTop, COLORS.glassDarkBottom] : [COLORS.glassLightTop, COLORS.glassLightBottom]}
        start={{ x: 0.15, y: 0 }}
        end={{ x: 0.85, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View
        style={[
          styles.border,
          { borderColor: isDark ? COLORS.glassDarkBorder : COLORS.glassLightBorder, borderRadius: radius },
        ]}
        pointerEvents="none"
      />
      {!isDark && (
        <Animated.View style={[styles.sheen, sheenStyle]} pointerEvents="none">
          <LinearGradient
            colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.65)', 'rgba(255,255,255,0)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      )}
      <View style={[styles.content, contentStyle]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: 16,
  },
  border: {
    ...StyleSheet.absoluteFillObject,
    borderWidth: 1,
  },
  sheen: {
    position: 'absolute',
    top: '-40%',
    left: 0,
    width: '36%',
    height: '180%',
  },
});
