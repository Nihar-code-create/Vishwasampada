import { useState } from 'react';
import {
  ActivityIndicator,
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
import PasswordField from './PasswordField';
import { COLORS, FONTS } from '../constants/theme';
import { useLanguage } from '../contexts/LanguageContext';
import { postForgotPasswordRequest, postForgotPasswordVerify, postForgotPasswordReset } from '../lib/api';

const EMPTY_STATE = { step: 'otp', code: '', newPassword: '', confirmNewPassword: '' };

// AuthModal already confirmed `email` is registered and sent it a code
// before this ever opens — there's no email-entry step here, just the OTP
// dialog it asked for, then (optionally) a new password.
export default function ForgotPasswordModal({ visible, email, onClose }) {
  const { t, fonts } = useLanguage();
  const [state, setState] = useState(EMPTY_STATE);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  // Unmounted (rather than just hidden) so every re-open starts clean —
  // same reasoning as AuthModal's own early-return guard.
  if (!visible) return null;

  const handleClose = () => {
    if (loading) return;
    setState(EMPTY_STATE);
    setError('');
    setInfo('');
    onClose();
  };

  const resendCode = async () => {
    setError('');
    setInfo('');
    setLoading(true);
    try {
      await postForgotPasswordRequest(email);
      setInfo(t('forgotPassword.info.codeResent'));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const verifyCode = async () => {
    const code = state.code.trim();
    if (!code) {
      setError(t('forgotPassword.errors.enterCode'));
      return;
    }
    setError('');
    setLoading(true);
    try {
      await postForgotPasswordVerify(email, code);
      setLoading(false);
      setState((s) => ({ ...s, step: 'confirm' }));
    } catch (err) {
      setLoading(false);
      setError(err.message);
    }
  };

  const submitNewPassword = async () => {
    if (!state.newPassword || !state.confirmNewPassword) {
      setError(t('forgotPassword.errors.enterPasswordTwice'));
      return;
    }
    if (state.newPassword !== state.confirmNewPassword) {
      setError(t('forgotPassword.errors.passwordsDontMatch'));
      return;
    }
    setError('');
    setLoading(true);
    try {
      await postForgotPasswordReset(email, state.code.trim(), state.newPassword);
      setLoading(false);
      setState((s) => ({ ...s, step: 'done' }));
    } catch (err) {
      setLoading(false);
      setError(err.message);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleClose}>
      <Pressable style={styles.backdrop} onPress={handleClose} />

      <KeyboardAvoidingView
        style={styles.centerWrap}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        pointerEvents="box-none"
      >
        <GlassSurface
          radius={24}
          intensity={100}
          overlayOpacity={1}
          style={styles.card}
          contentStyle={styles.cardContent}
        >
          <View style={styles.header}>
            <Text style={[styles.title, { fontFamily: fonts.bold }]}>
              {state.step === 'otp' && t('forgotPassword.enterCodeTitle')}
              {state.step === 'confirm' && t('forgotPassword.confirmTitle')}
              {state.step === 'newPassword' && t('forgotPassword.newPasswordTitle')}
              {state.step === 'done' && t('forgotPassword.doneTitle')}
            </Text>
            <Pressable onPress={handleClose} hitSlop={10}>
              <Ionicons name="close" size={20} color={COLORS.textPrimary} />
            </Pressable>
          </View>

          {state.step === 'otp' && (
            <>
              <Text style={[styles.helperText, { fontFamily: fonts.regular }]}>
                {t('forgotPassword.helperEnterOtp', { email })}
              </Text>
              <TextInput
                style={[styles.input, { fontFamily: fonts.regular }]}
                placeholder={t('forgotPassword.codePlaceholder')}
                placeholderTextColor="rgba(0,0,0,0.4)"
                keyboardType="number-pad"
                maxLength={6}
                value={state.code}
                onChangeText={(text) => setState((s) => ({ ...s, code: text }))}
              />
              <Pressable onPress={resendCode} hitSlop={6} disabled={loading} style={styles.resendLink}>
                <Text style={[styles.resendLinkText, { fontFamily: fonts.medium }]}>{t('forgotPassword.resendCode')}</Text>
              </Pressable>
            </>
          )}

          {state.step === 'confirm' && (
            <Text style={[styles.helperText, { fontFamily: fonts.regular }]}>{t('forgotPassword.confirmQuestion')}</Text>
          )}

          {state.step === 'newPassword' && (
            <>
              <PasswordField
                placeholder={t('forgotPassword.newPasswordPlaceholder')}
                value={state.newPassword}
                onChangeText={(text) => setState((s) => ({ ...s, newPassword: text }))}
              />
              <PasswordField
                placeholder={t('forgotPassword.reEnterNewPasswordPlaceholder')}
                value={state.confirmNewPassword}
                onChangeText={(text) => setState((s) => ({ ...s, confirmNewPassword: text }))}
              />
            </>
          )}

          {state.step === 'done' && (
            <Text style={[styles.helperText, { fontFamily: fonts.regular }]}>{t('forgotPassword.doneMessage')}</Text>
          )}

          <View style={styles.footer}>
            {!!error && <Text style={[styles.error, { fontFamily: fonts.medium }]}>{error}</Text>}
            {!error && !!info && <Text style={[styles.info, { fontFamily: fonts.medium }]}>{info}</Text>}

            {state.step === 'confirm' ? (
              <View style={styles.confirmRow}>
                <Pressable style={styles.skipButton} onPress={handleClose} disabled={loading}>
                  <Text style={[styles.skipButtonText, { fontFamily: fonts.medium }]}>{t('forgotPassword.skipForNow')}</Text>
                </Pressable>
                <Pressable
                  style={[styles.submitButton, styles.confirmChangeButton]}
                  onPress={() => setState((s) => ({ ...s, step: 'newPassword' }))}
                  disabled={loading}
                >
                  <LinearGradient
                    colors={COLORS.indicator}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.submitFill}
                  >
                    <Text style={[styles.submitText, { fontFamily: fonts.bold }]}>{t('forgotPassword.changePassword')}</Text>
                  </LinearGradient>
                </Pressable>
              </View>
            ) : (
              <Pressable
                style={styles.submitButton}
                onPress={state.step === 'otp' ? verifyCode : state.step === 'done' ? handleClose : submitNewPassword}
                disabled={loading}
              >
                <LinearGradient
                  colors={COLORS.indicator}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.submitFill}
                >
                  {loading ? (
                    <ActivityIndicator color="#1c1408" />
                  ) : (
                    <Text style={[styles.submitText, { fontFamily: fonts.bold }]}>
                      {state.step === 'otp'
                        ? t('forgotPassword.verify')
                        : state.step === 'done'
                          ? t('forgotPassword.doneButton')
                          : t('forgotPassword.changePassword')}
                    </Text>
                  )}
                </LinearGradient>
              </Pressable>
            )}
          </View>
        </GlassSurface>
      </KeyboardAvoidingView>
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  title: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  helperText: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: 'rgba(0,0,0,0.6)',
    marginBottom: 14,
  },
  input: {
    height: 46,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.06)',
    paddingHorizontal: 14,
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.textPrimary,
    marginBottom: 10,
  },
  resendLink: {
    alignSelf: 'flex-start',
    marginBottom: 4,
  },
  resendLinkText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: 'rgba(0,0,0,0.45)',
    textDecorationLine: 'underline',
  },
  footer: {
    paddingTop: 12,
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#b91c1c',
    marginBottom: 10,
  },
  info: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#166534',
    marginBottom: 10,
  },
  submitButton: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  confirmRow: {
    flexDirection: 'row',
    gap: 10,
  },
  confirmChangeButton: {
    flex: 1,
  },
  skipButton: {
    flex: 1,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
  skipButtonText: {
    fontFamily: FONTS.medium,
    fontSize: 15,
    color: COLORS.textPrimary,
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
