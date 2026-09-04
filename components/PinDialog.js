import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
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

// Reusable 6-digit PIN dialog. mode="create" asks for the PIN twice and
// hands the confirmed PIN to onSubmit; mode="verify" asks once and expects
// onSubmit to report back whether it matched.
export default function PinDialog({ visible, mode = 'verify', title, subtitle, onSubmit, onClose }) {
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!visible) return null;

  const reset = () => {
    setPin('');
    setConfirmPin('');
    setError('');
    setSubmitting(false);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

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
      return;
    }
    reset();
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={handleClose}>
      <View style={styles.modalRoot}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />

        <KeyboardAvoidingView
          style={styles.centerWrap}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          pointerEvents="box-none"
        >
          <GlassSurface
            radius={22}
            intensity={100}
            overlayOpacity={1}
            style={styles.card}
            contentStyle={styles.cardContent}
          >
            <View style={styles.header}>
              <Text style={styles.title}>{title}</Text>
              <Pressable onPress={handleClose} hitSlop={10}>
                <Ionicons name="close" size={20} color={COLORS.textPrimary} />
              </Pressable>
            </View>

            {!!subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}

            <Text style={styles.label}>{mode === 'create' ? 'New PIN' : 'PIN'}</Text>
            <TextInput
              style={styles.pinInput}
              placeholder="••••••"
              placeholderTextColor="rgba(0,0,0,0.3)"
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
                  placeholderTextColor="rgba(0,0,0,0.3)"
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
          </GlassSurface>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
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
    maxWidth: 340,
    backgroundColor: '#ffffff',
  },
  cardContent: {
    padding: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  title: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  subtitle: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: 'rgba(0,0,0,0.6)',
    marginBottom: 14,
  },
  label: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: 'rgba(0,0,0,0.5)',
    marginBottom: 6,
  },
  pinInput: {
    height: 50,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.04)',
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.18)',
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
    color: '#b91c1c',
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
