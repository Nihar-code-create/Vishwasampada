import { StyleSheet, Text, View } from 'react-native';
import { COLORS, FONTS } from '../constants/theme';

export default function BlankPage({ title, children }) {
  return (
    <View style={styles.container}>
      <Text style={styles.heading}>{title}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingTop: 4,
    gap: 16,
  },
  heading: {
    color: COLORS.textOnDark,
    fontFamily: FONTS.extraBold,
    fontSize: 24,
    letterSpacing: 0.5,
  },
});
