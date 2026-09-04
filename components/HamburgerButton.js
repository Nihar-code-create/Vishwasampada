import { Pressable, StyleSheet, View } from 'react-native';
import GlassSurface from './GlassSurface';

export default function HamburgerButton({ onPress }) {
  return (
    <Pressable onPress={onPress} hitSlop={10}>
      <GlassSurface
        radius={14}
        intensity={50}
        style={styles.button}
        contentStyle={styles.content}
      >
        <View style={styles.bar} />
        <View style={styles.bar} />
        <View style={styles.bar} />
      </GlassSurface>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 44,
    height: 44,
  },
  content: {
    flex: 1,
    padding: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  bar: {
    width: 18,
    height: 2,
    borderRadius: 1,
    backgroundColor: '#ffffff',
  },
});
