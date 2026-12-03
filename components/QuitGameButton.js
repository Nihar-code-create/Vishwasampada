import { Pressable, StyleSheet, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS } from '../constants/theme';

// Same small-pill look every game already used for its own "New Game"/
// "New Puzzle" header button — reused here so "Quit" sits next to it
// consistently instead of each game re-declaring the same styles.
export default function QuitGameButton({ onPress, style }) {
  return (
    <Pressable style={[styles.button, style]} onPress={onPress} hitSlop={10}>
      <Ionicons name="exit-outline" size={15} color={COLORS.textPrimary} />
      <Text style={styles.text}>Quit</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
  text: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: COLORS.textPrimary,
  },
});
