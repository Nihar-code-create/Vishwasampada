import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import SignInPrompt from './SignInPrompt';
import { COLORS, FONTS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';
import { REPORT_REASONS, sendReport } from '../lib/reports';

// The in-app report/flag control, shared by every surface that needs one.
//
// Two separate Play requirements land on this single dialog. The
// generative-AI policy requires an in-app way to report offensive
// AI-generated content, in context — the Career Planner renders whatever
// Gemini returns, so its result screen opens this with subjectType
// 'career_plan' plus a snapshot of the plan text. The user-generated
// content rules expect the same wherever one user can see another's name
// and uploaded avatar, which is the Users directory — UserDetailDialog
// opens this with subjectType 'user'.
//
// Follows SubmitSuggestionDialog's shape (one Modal, a sent-confirmation
// step, no backdrop dismissal until it has actually been sent) so it
// reads as part of the same app rather than a bolted-on compliance
// screen.
export default function ReportContentDialog({
  visible,
  onClose,
  subjectType,
  subjectId,
  subjectExcerpt,
  title = 'Report content',
  description,
}) {
  const { user } = useAuth();
  const [reason, setReason] = useState(null);
  const [details, setDetails] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) return;
    setReason(null);
    setDetails('');
    setSending(false);
    setSent(false);
    setError('');
  }, [visible]);

  if (!visible) return null;

  const handleSend = async () => {
    if (!reason) {
      setError('Please choose a reason.');
      return;
    }
    setSending(true);
    setError('');
    const { error: sendError } = await sendReport({
      subjectType,
      subjectId,
      reason,
      details: details.trim(),
      subjectExcerpt,
    });
    setSending(false);
    if (sendError) {
      setError(sendError.message || 'Could not send your report. Please try again.');
      return;
    }
    setSent(true);
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalRoot}>
        {sent && <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />}

        <KeyboardAvoidingView
          style={styles.centerWrap}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          pointerEvents="box-none"
        >
          <GlassSurface radius={24} style={styles.card} contentStyle={styles.cardContent}>
            {sent ? (
              <View style={styles.sentWrap}>
                <View style={styles.sentIcon}>
                  <Ionicons name="checkmark" size={28} color="#16a34a" />
                </View>
                <Text style={styles.sentTitle}>Report sent</Text>
                <Text style={styles.sentMessage}>
                  Thanks — our moderators will review this.
                </Text>
                <Pressable style={[styles.sendButton, styles.sentDoneButton]} onPress={onClose}>
                  <LinearGradient
                    colors={COLORS.indicator}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.sendFill}
                  >
                    <Text style={styles.sendText}>Done</Text>
                  </LinearGradient>
                </Pressable>
              </View>
            ) : (
              <>
                <View style={styles.header}>
                  <Pressable onPress={onClose} hitSlop={10} style={styles.backButton}>
                    <Ionicons name="chevron-back" size={22} color={COLORS.textPrimary} />
                  </Pressable>
                  <Text style={styles.title}>{title}</Text>
                  <View style={styles.backButton} />
                </View>

                {!user ? (
                  <SignInPrompt message="Sign in to report this." />
                ) : (
                  <ScrollView keyboardShouldPersistTaps="handled" style={styles.fieldsScroll}>
                    {!!description && <Text style={styles.description}>{description}</Text>}

                    <Text style={styles.label}>Why are you reporting this?</Text>
                    {REPORT_REASONS.map((option) => {
                      const selected = reason === option.key;
                      return (
                        <Pressable
                          key={option.key}
                          style={[styles.reasonRow, selected && styles.reasonRowSelected]}
                          onPress={() => {
                            setReason(option.key);
                            setError('');
                          }}
                        >
                          <Ionicons
                            name={selected ? 'radio-button-on' : 'radio-button-off'}
                            size={18}
                            color={selected ? COLORS.textAccent : 'rgba(0,0,0,0.35)'}
                          />
                          <Text style={[styles.reasonText, selected && styles.reasonTextSelected]}>
                            {option.label}
                          </Text>
                        </Pressable>
                      );
                    })}

                    <TextInput
                      style={[styles.input, styles.detailsInput]}
                      placeholder="Anything else we should know? (optional)"
                      placeholderTextColor="rgba(0,0,0,0.4)"
                      value={details}
                      onChangeText={setDetails}
                      multiline
                      maxLength={2000}
                    />

                    {!!error && <Text style={styles.error}>{error}</Text>}

                    <Pressable style={styles.sendButton} onPress={handleSend} disabled={sending}>
                      <LinearGradient
                        colors={COLORS.indicator}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={styles.sendFill}
                      >
                        {sending ? (
                          <ActivityIndicator color="#1c1408" />
                        ) : (
                          <Text style={styles.sendText}>Send report</Text>
                        )}
                      </LinearGradient>
                    </Pressable>
                  </ScrollView>
                )}
              </>
            )}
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
    maxWidth: 380,
    maxHeight: '85%',
    backgroundColor: '#ffffff',
  },
  cardContent: {
    padding: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  backButton: {
    width: 28,
  },
  title: {
    flex: 1,
    textAlign: 'center',
    fontFamily: FONTS.bold,
    fontSize: 17,
    color: COLORS.textPrimary,
  },
  fieldsScroll: {
    flexGrow: 0,
  },
  description: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    lineHeight: 19,
    color: 'rgba(0,0,0,0.6)',
    marginBottom: 14,
  },
  label: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: COLORS.textPrimary,
    marginBottom: 8,
  },
  reasonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'transparent',
    backgroundColor: 'rgba(0,0,0,0.04)',
    marginBottom: 6,
  },
  reasonRowSelected: {
    borderColor: COLORS.textAccent,
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
  reasonText: {
    flex: 1,
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  reasonTextSelected: {
    fontFamily: FONTS.semiBold,
  },
  input: {
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.06)',
    paddingHorizontal: 14,
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.textPrimary,
    marginTop: 10,
    marginBottom: 10,
  },
  detailsInput: {
    height: 110,
    paddingTop: 12,
    textAlignVertical: 'top',
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#b91c1c',
    marginBottom: 10,
  },
  sendButton: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  sendFill: {
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#1c1408',
  },
  sentWrap: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
  },
  sentIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(22,163,74,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  sentTitle: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  sentMessage: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    lineHeight: 19,
    color: 'rgba(0,0,0,0.6)',
    textAlign: 'center',
    marginBottom: 10,
  },
  sentDoneButton: {
    alignSelf: 'stretch',
  },
});
