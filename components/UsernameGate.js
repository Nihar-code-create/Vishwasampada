import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';
import { updateUsername } from '../lib/profile';

// Forces every signed-in account that still has no username — predating
// the username system, or just never having gone through AuthModal's own
// post-signup username step (e.g. they're logging in, not signing up) — to
// pick one the moment the real app would otherwise show. Unquittable, the
// same way AuthModal's own post-signup steps are: a username is now a
// required, permanent part of every account.
export default function UsernameGate() {
  const { profile, refreshProfile, postSignupFlowActive } = useAuth();
  const [username, setUsername] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Suppressed while AuthModal's own post-signup flow (birthday ->
  // celebration) is on screen — that flow leaves profile.username null for
  // its entire duration too, and showing this Modal at the same time as
  // that one is the exact double-Modal problem the rest of this file warns
  // about. Once that flow closes, this takes over automatically.
  const visible = !!profile && !profile.username && !postSignupFlowActive;

  useEffect(() => {
    if (visible) {
      setUsername('');
      setError('');
    }
  }, [visible]);

  if (!visible) return null;

  const handleSave = async () => {
    const trimmed = username.trim();
    if (!trimmed) {
      setError('Enter a username.');
      return;
    }
    if (/\s/.test(trimmed)) {
      setError("Username can't contain spaces.");
      return;
    }
    setError('');
    setSaving(true);
    const { error: saveError } = await updateUsername(trimmed);
    setSaving(false);
    if (saveError) {
      setError(saveError.message || 'Could not save your username. Please try again.');
      return;
    }
    await refreshProfile();
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => {}}>
      <View style={styles.backdrop} />
      <View style={styles.centerWrap} pointerEvents="box-none">
        <GlassSurface
          radius={24}
          intensity={100}
          overlayOpacity={1}
          style={styles.card}
          contentStyle={styles.cardContent}
        >
          <Text style={styles.title}>Choose a username</Text>
          <Text style={styles.subtitle}>
            Pick a unique username for your account — no spaces. You'll use this to be identified in the app.
          </Text>

          <View style={styles.inputRow}>
            <Text style={styles.atSign}>@</Text>
            <TextInput
              style={styles.input}
              placeholder="username"
              placeholderTextColor="rgba(0,0,0,0.4)"
              value={username}
              onChangeText={(text) => setUsername(text.replace(/\s/g, ''))}
              autoCapitalize="none"
              autoCorrect={false}
              autoFocus
            />
          </View>

          {!!error && <Text style={styles.error}>{error}</Text>}

          <Pressable style={styles.submitButton} onPress={handleSave} disabled={saving}>
            <LinearGradient
              colors={COLORS.indicator}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.submitFill}
            >
              {saving ? <ActivityIndicator color="#1c1408" /> : <Text style={styles.submitText}>Continue</Text>}
            </LinearGradient>
          </Pressable>
        </GlassSurface>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  centerWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#ffffff',
  },
  cardContent: {
    padding: 20,
  },
  title: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
    marginBottom: 8,
  },
  subtitle: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: 'rgba(0,0,0,0.6)',
    marginBottom: 18,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 46,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.06)',
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  atSign: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: 'rgba(0,0,0,0.5)',
    marginRight: 2,
  },
  input: {
    flex: 1,
    height: '100%',
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#b91c1c',
    marginBottom: 10,
  },
  submitButton: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  submitFill: {
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#1c1408',
  },
});
