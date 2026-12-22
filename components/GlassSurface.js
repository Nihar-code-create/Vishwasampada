import { StyleSheet, View } from 'react-native';
import { COLORS } from '../constants/theme';

// Theme v3 "Paper and Ink" surface tile: one solid colour, no blur, no
// gradient. Used to be a BlurView + translucent-gradient "frosted glass"
// recipe, but expo-blur's dark tint renders unreliably on Android in a
// standalone/production build (it showed up as a flat white wash instead
// of a dark blur, even though it looked right in local dev) — so every
// tile is now just an opaque fill, which can't render wrong the same way.
// `tone` is kept (every call site still passes "light" or "dark") but both
// render identically: there's only the one surface colour now.
export default function GlassSurface({ children, style, contentStyle, radius = 18 }) {
  return (
    <View style={[styles.surface, { borderRadius: radius }, style]}>
      <View style={[styles.content, contentStyle]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  surface: {
    overflow: 'hidden',
    backgroundColor: COLORS.bgElevated2,
    borderWidth: 1,
    borderColor: COLORS.glassBorder2,
  },
  content: {
    padding: 16,
  },
});
