import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import SignInPrompt from './SignInPrompt';
import SubmitSuggestionDialog from './SubmitSuggestionDialog';
import { COLORS, FONTS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';

export default function SuggestionsPage() {
  const { user } = useAuth();
  const [suggestOpen, setSuggestOpen] = useState(false);

  if (!user) {
    return <SignInPrompt message="Sign in to send a suggestion." />;
  }

  return (
    <View style={styles.container}>
      <Pressable style={styles.newButton} onPress={() => setSuggestOpen(true)}>
        <Ionicons name="add-circle-outline" size={18} color={COLORS.textOnDark} />
        <Text style={styles.newButtonText}>New Suggestion</Text>
      </Pressable>

      <GlassSurface radius={22} intensity={45} contentStyle={styles.introCard}>
        <Text style={styles.introText}>
          Tell us what you'd like to see — new features, fixes, anything. Your suggestion goes
          straight to our mods and CAP educators.
        </Text>
      </GlassSurface>

      <SubmitSuggestionDialog visible={suggestOpen} onClose={() => setSuggestOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
  },
  newButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 46,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: COLORS.glassBorder,
    borderStyle: 'dashed',
  },
  newButtonText: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: COLORS.textOnDark,
  },
  introCard: {
    paddingVertical: 18,
    paddingHorizontal: 16,
  },
  introText: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    lineHeight: 20,
    color: 'rgba(0,0,0,0.6)',
  },
});
