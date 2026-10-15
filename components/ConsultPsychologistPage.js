import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import SignInPrompt from './SignInPrompt';
import ConsultPsychologistDialog from './ConsultPsychologistDialog';
import { COLORS, FONTS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';

export default function ConsultPsychologistPage() {
  const { user } = useAuth();
  const [requestOpen, setRequestOpen] = useState(false);

  if (!user) {
    return <SignInPrompt message="Sign in to consult a psychologist." />;
  }

  return (
    <View style={styles.container}>
      <Pressable style={styles.newButton} onPress={() => setRequestOpen(true)}>
        <Ionicons name="add-circle-outline" size={18} color={COLORS.textOnDark} />
        <Text style={styles.newButtonText}>New Request</Text>
      </Pressable>

      <GlassSurface radius={22} intensity={45} contentStyle={styles.introCard}>
        <Text style={styles.introText}>
          Reach out privately — a psychologist from our team will get back to you after reading your message.
        </Text>
      </GlassSurface>

      <ConsultPsychologistDialog visible={requestOpen} onClose={() => setRequestOpen(false)} />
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
