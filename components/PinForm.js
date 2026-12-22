import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { COLORS, FONTS } from '../constants/theme';

// Just the PIN entry form — no Modal/backdrop of its own, so it can be
// embedded directly inside a caller's existing Modal (avoiding Android's
// broken handling of two simultaneously-visible native Modals) as well as
// wrapped in its own Modal for standalone use (see PinDialog).
export default function PinForm({ mode = 'verify', subtitle, onSubmit }) {
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async () => {
    if (pin.length !== 6) {
      setError('Enter a 6-digit PIN.');
      return;
    }
    if (mode === 'create' && pin !== confirmPin) {
      setError('PINs do not match.');
      return;
    }
    setSubmitting(true);
    setError('');
    const { error: submitError } = await onSubmit(pin);
    setSubmitting(false);
    if (submitError) {
      setError(submitError.message);
      setPin('');
      setConfirmPin('');
    }
  };

  return (
    <View>
      {!!subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}

      <Text style={styles.label}>{mode === 'create' ? 'New PIN' : 'PIN'}</Text>
      <TextInput
        style={styles.pinInput}
        placeholder="••••••"
        placeholderTextColor="rgba(255,255,255,0.3)"
        value={pin}
        onChangeText={(text) => setPin(text.replace(/[^0-9]/g, '').slice(0, 6))}
        keyboardType="number-pad"
        secureTextEntry
        maxLength={6}
        autoFocus
      />

      {mode === 'create' && (
        <>
          <Text style={styles.label}>Confirm PIN</Text>
          <TextInput
            style={styles.pinInput}
            placeholder="••••••"
            placeholderTextColor="rgba(255,255,255,0.3)"
            value={confirmPin}
            onChangeText={(text) => setConfirmPin(text.replace(/[^0-9]/g, '').slice(0, 6))}
            keyboardType="number-pad"
            secureTextEntry
            maxLength={6}
          />
        </>
      )}

      {!!error && <Text style={styles.error}>{error}</Text>}

      <Pressable style={styles.submitButton} onPress={handleSubmit} disabled={submitting}>
        <LinearGradient
          colors={COLORS.indicator}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.submitFill}
        >
          <Text style={styles.submitText}>
            {submitting ? 'Please wait…' : mode === 'create' ? 'Create PIN' : 'Unlock'}
          </Text>
        </LinearGradient>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  subtitle: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: COLORS.grey300,
    marginBottom: 14,
  },
  label: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: COLORS.grey500,
    marginBottom: 6,
  },
  pinInput: {
    height: 50,
    borderRadius: 14,
    backgroundColor: COLORS.glassTop,
    borderWidth: 1.5,
    borderColor: COLORS.glassBorder2,
    paddingHorizontal: 14,
    fontFamily: FONTS.semiBold,
    fontSize: 20,
    letterSpacing: 8,
    textAlign: 'center',
    color: COLORS.textPrimary,
    marginBottom: 14,
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: COLORS.grey100,
    marginBottom: 8,
  },
  submitButton: {
    marginTop: 4,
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
