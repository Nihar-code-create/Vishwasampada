import { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import AuthModal from './AuthModal';
import { COLORS, FONTS } from '../constants/theme';

export default function SignInPrompt({ message }) {
  const [authOpen, setAuthOpen] = useState(false);

  return (
    <GlassSurface radius={22} intensity={45} contentStyle={styles.card}>
      <Ionicons name="lock-closed-outline" size={26} color="rgba(0,0,0,0.45)" />
      <Text style={styles.title}>You&rsquo;re not signed in</Text>
      <Text style={styles.message}>{message}</Text>

      <Pressable style={styles.authButton} onPress={() => setAuthOpen(true)}>
        <LinearGradient
          colors={COLORS.indicator}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.authButtonFill}
        >
          <Text style={styles.authButtonText}>Login / Sign Up</Text>
        </LinearGradient>
      </Pressable>

      <AuthModal visible={authOpen} onClose={() => setAuthOpen(false)} />
    </GlassSurface>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 28,
  },
  title: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  message: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: 'rgba(0,0,0,0.55)',
    textAlign: 'center',
  },
  authButton: {
    marginTop: 8,
    alignSelf: 'stretch',
    borderRadius: 16,
    overflow: 'hidden',
  },
  authButtonFill: {
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  authButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#1c1408',
  },
});
