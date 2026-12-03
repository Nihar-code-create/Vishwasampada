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
import { sendConsultRequest } from '../lib/consultRequests';

const EMPTY_FORM = { name: '', mobileNumber: '', problem: '' };

// Opened by the "New Request" button on the Consult Psychologist page — the
// back chevron (not an X) is the only way out once the form is open, since
// tapping the backdrop deliberately does nothing here: a half-written
// problem description is easy to lose to a stray tap.
function RequestForm({ form, update, error, onClose, onReview }) {
  const { user } = useAuth();

  return (
    <>
      <View style={styles.header}>
        <Pressable onPress={onClose} hitSlop={10} style={styles.backButton}>
          <Ionicons name="chevron-back" size={22} color={COLORS.textPrimary} />
        </Pressable>
        <Text style={styles.title}>New Request</Text>
        <View style={styles.backButton} />
      </View>

      {!user ? (
        <SignInPrompt message="Sign in to send a message to our psychologist." />
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" style={styles.fieldsScroll}>
          <TextInput
            style={styles.input}
            placeholder="Name"
            placeholderTextColor="rgba(0,0,0,0.4)"
            value={form.name}
            onChangeText={update('name')}
          />

          <TextInput
            style={styles.input}
            placeholder="Phone number"
            placeholderTextColor="rgba(0,0,0,0.4)"
            keyboardType="phone-pad"
            value={form.mobileNumber}
            onChangeText={update('mobileNumber')}
          />

          <TextInput
            style={[styles.input, styles.problemInput]}
            placeholder="Describe your problem"
            placeholderTextColor="rgba(0,0,0,0.4)"
            value={form.problem}
            onChangeText={update('problem')}
            multiline
          />

          {!!error && <Text style={styles.error}>{error}</Text>}

          <Pressable style={styles.sendButton} onPress={onReview}>
            <LinearGradient colors={COLORS.indicator} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.sendFill}>
              <Text style={styles.sendText}>Review Request</Text>
            </LinearGradient>
          </Pressable>
        </ScrollView>
      )}
    </>
  );
}

// Shown after "Review Request" — lets the user double-check what they
// typed before it actually goes out, since once sent there's no edit/undo
// on the psychologist's side. "Edit" goes back to the form step with
// everything still filled in; "Confirm & Send" is the only thing that
// actually calls sendConsultRequest.
function ReviewDetails({ form, sending, error, onEdit, onConfirm }) {
  return (
    <>
      <View style={styles.header}>
        <Pressable onPress={onEdit} hitSlop={10} style={styles.backButton} disabled={sending}>
          <Ionicons name="chevron-back" size={22} color={COLORS.textPrimary} />
        </Pressable>
        <Text style={styles.title}>Review Request</Text>
        <View style={styles.backButton} />
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" style={styles.fieldsScroll}>
        <Text style={styles.reviewHint}>Please check these details before sending.</Text>

        <View style={styles.reviewRow}>
          <Text style={styles.reviewLabel}>Name</Text>
          <Text style={styles.reviewValue}>{form.name.trim()}</Text>
        </View>
        <View style={styles.reviewRow}>
          <Text style={styles.reviewLabel}>Phone number</Text>
          <Text style={styles.reviewValue}>{form.mobileNumber.trim()}</Text>
        </View>
        <View style={[styles.reviewRow, styles.reviewRowLast]}>
          <Text style={styles.reviewLabel}>Problem</Text>
          <Text style={styles.reviewValue}>{form.problem.trim()}</Text>
        </View>

        {!!error && <Text style={styles.error}>{error}</Text>}

        <View style={styles.reviewActions}>
          <Pressable style={styles.editButton} onPress={onEdit} disabled={sending}>
            <Text style={styles.editButtonText}>Edit</Text>
          </Pressable>
          <Pressable style={[styles.sendButton, styles.reviewConfirmFlex]} onPress={onConfirm} disabled={sending}>
            <LinearGradient colors={COLORS.indicator} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.sendFill}>
              {sending ? <ActivityIndicator color="#1c1408" /> : <Text style={styles.sendText}>Confirm & Send</Text>}
            </LinearGradient>
          </Pressable>
        </View>
      </ScrollView>
    </>
  );
}

function SentConfirmation({ onDone }) {
  return (
    <View style={styles.sentWrap}>
      <View style={styles.sentIcon}>
        <Ionicons name="checkmark" size={28} color="#16a34a" />
      </View>
      <Text style={styles.sentTitle}>Request sent</Text>
      <Text style={styles.sentMessage}>
        Our team has received your request and will reach out to you soon.
      </Text>
      <Pressable style={[styles.sendButton, styles.sentDoneButton]} onPress={onDone}>
        <LinearGradient colors={COLORS.indicator} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.sendFill}>
          <Text style={styles.sendText}>Done</Text>
        </LinearGradient>
      </Pressable>
    </View>
  );
}

export default function ConsultPsychologistDialog({ visible, onClose }) {
  // Three steps: fill the form, review exactly what will be sent, then the
  // sent confirmation. Only "review" actually validates the fields, and
  // only "Confirm & Send" in that review step calls sendConsultRequest —
  // so nothing goes out until the user has seen and approved the details.
  const [step, setStep] = useState('form');
  const [form, setForm] = useState(EMPTY_FORM);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (visible) {
      setStep('form');
      setForm(EMPTY_FORM);
      setError('');
    }
  }, [visible]);

  if (!visible) return null;

  const update = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  const handleClose = () => {
    setStep('form');
    onClose();
  };

  const handleReview = () => {
    if (!form.name.trim() || !form.mobileNumber.trim() || !form.problem.trim()) {
      setError('Please fill in every field.');
      return;
    }
    setError('');
    setStep('review');
  };

  const handleEdit = () => {
    setError('');
    setStep('form');
  };

  const handleConfirmSend = async () => {
    setSending(true);
    setError('');
    const { error: sendError } = await sendConsultRequest({
      fullName: form.name.trim(),
      mobileNumber: form.mobileNumber.trim(),
      problem: form.problem.trim(),
    });
    setSending(false);
    if (sendError) {
      setError(sendError.message || 'Could not send your request. Please try again.');
      return;
    }
    setStep('sent');
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={handleClose}>
      <View style={styles.modalRoot}>
        {/* Only the sent-confirmation step dismisses on a backdrop tap — while
            the form or review is open, tapping the sides must not discard
            what's typed. */}
        {step === 'sent' && <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />}

        <KeyboardAvoidingView
          style={styles.centerWrap}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          pointerEvents="box-none"
        >
          <GlassSurface radius={24} style={styles.card} contentStyle={styles.cardContent}>
            {step === 'form' && (
              <RequestForm form={form} update={update} error={error} onClose={handleClose} onReview={handleReview} />
            )}

            {step === 'review' && (
              <ReviewDetails
                form={form}
                sending={sending}
                error={error}
                onEdit={handleEdit}
                onConfirm={handleConfirmSend}
              />
            )}

            {step === 'sent' && <SentConfirmation onDone={handleClose} />}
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
    marginBottom: 16,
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
  problemInput: {
    height: 120,
    paddingTop: 12,
    textAlignVertical: 'top',
  },
  reviewHint: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: 'rgba(0,0,0,0.55)',
    marginBottom: 14,
  },
  reviewRow: {
    gap: 4,
    paddingBottom: 12,
    marginBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.08)',
  },
  reviewRowLast: {
    borderBottomWidth: 0,
    marginBottom: 4,
  },
  reviewLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    color: 'rgba(0,0,0,0.4)',
  },
  reviewValue: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.textPrimary,
    lineHeight: 20,
  },
  reviewActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  reviewConfirmFlex: {
    flex: 1,
  },
  editButton: {
    flex: 1,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
  editButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.textPrimary,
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
