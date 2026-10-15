import { Pressable, StyleSheet } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';

// A small glass tile floating directly on the fluid background — no solid
// header bar behind it in the redesign, so it carries its own translucency.
export default function BackButton({ onPress }) {
  return (
    <Pressable onPress={onPress} hitSlop={10} style={styles.button}>
      <BlurView intensity={30} tint="light" style={StyleSheet.absoluteFill} />
      <LinearGradient
        colors={['rgba(255,255,255,0.28)', 'rgba(255,255,255,0.1)']}
        style={StyleSheet.absoluteFill}
      />
      <Ionicons name="chevron-back" size={22} color="#ffffff" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 44,
    height: 44,
    borderRadius: 14,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
