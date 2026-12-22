import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';
import { setBaseUrl } from '../lib/serverConfig';

// Shown once, before anything else, on a fresh install (and again whenever
// the saved URL is cleared from Account > Server URL). The APK ships with
// no backend baked in — this is how a sideloaded build is pointed at
// wherever the API is actually running (a local-network address while
// developing the backend, e.g. http://192.168.1.5:3000, or a real
// deployed URL), without needing a rebuild.
export default function ServerUrlScreen({ onSaved }) {
  const [url, setUrl] = useState('');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState(null);

  const handleContinue = async () => {
    const trimmed = url.trim();
    if (!trimmed) {
      setError('Enter the server address first.');
      return;
    }
    // Let people type "192.168.1.5:3000" without the scheme.
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;

    setChecking(true);
    setError(null);
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6000);
      let reachable = true;
      try {
        await fetch(withScheme, { signal: controller.signal });
      } catch (err) {
        // A non-2xx/connection-refused response still proves the host
        // answers; only a timeout/DNS failure means it's unreachable.
        reachable = err.name !== 'AbortError' && err.message !== 'Network request failed';
      } finally {
        clearTimeout(timeout);
      }
      if (!reachable) {
        setError("Couldn't reach that address. Check it's correct and your device can reach it.");
        setChecking(false);
        return;
      }
      await setBaseUrl(withScheme);
      onSaved();
    } catch (err) {
      setError('Something went wrong saving that address. Try again.');
      setChecking(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <LinearGradient colors={[COLORS.deepMaroon, COLORS.crimson]} style={StyleSheet.absoluteFill} />

      <View style={styles.content}>
        <GlassSurface style={styles.card} contentStyle={styles.cardContent} radius={24}>
          <View style={styles.iconWrap}>
            <Ionicons name="server-outline" size={28} color={COLORS.grey500} />
          </View>

          <Text style={styles.title}>Connect to your server</Text>
          <Text style={styles.subtitle}>
            Enter the address where the Vishwasampada backend is running — for example your
            computer's local address while testing, such as http://192.168.1.5:3000.
          </Text>

          <TextInput
            style={styles.input}
            placeholder="http://192.168.1.5:3000"
            placeholderTextColor="rgba(0,0,0,0.4)"
            value={url}
            onChangeText={setUrl}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            editable={!checking}
            onSubmitEditing={handleContinue}
          />

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          <Pressable style={styles.submitButton} onPress={handleContinue} disabled={checking}>
            <LinearGradient
              colors={COLORS.indicator}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.submitFill}
            >
              {checking ? (
                <ActivityIndicator color="#1c1408" />
              ) : (
                <Text style={styles.submitText}>Continue</Text>
              )}
            </LinearGradient>
          </Pressable>

          <Text style={styles.hint}>You can change this later from Account &gt; Server URL.</Text>
        </GlassSurface>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
  },
  cardContent: {
    padding: 24,
  },
  iconWrap: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: 'rgba(108,76,241,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {
    fontFamily: FONTS.bold,
    fontSize: 20,
    color: COLORS.textPrimary,
    marginBottom: 8,
  },
  subtitle: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: COLORS.mutedInk,
    lineHeight: 19,
    marginBottom: 20,
  },
  input: {
    height: 48,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.06)',
    paddingHorizontal: 14,
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.textPrimary,
    marginBottom: 12,
  },
  errorText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: COLORS.grey100,
    marginBottom: 12,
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
  hint: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: COLORS.mutedInk,
    textAlign: 'center',
    marginTop: 14,
  },
});
