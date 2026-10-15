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
function RequestForm({ onClose, onSent }) {
  const { user } = useAuth();
  const [form, setForm] = useState(EMPTY_FORM);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const update = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  const handleSend = async () => {
    if (!form.name.trim() || !form.mobileNumber.trim() || !form.problem.trim()) {
      setError('Please fill in every field.');
      return;
    }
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
    onSent();
  };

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

          <Pressable style={styles.sendButton} onPress={handleSend} disabled={sending}>
            <LinearGradient colors={COLORS.indicator} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.sendFill}>
              {sending ? (
                <ActivityIndicator color="#1c1408" />
              ) : (
                <Text style={styles.sendText}>Send Message to Psychologist</Text>
              )}
            </LinearGradient>
          </Pressable>
        </ScrollView>
      )}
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
  const [step, setStep] = useState('form');

  useEffect(() => {
    if (visible) setStep('form');
  }, [visible]);

  if (!visible) return null;

  const handleClose = () => {
    setStep('form');
    onClose();
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={handleClose}>
      <View style={styles.modalRoot}>
        {/* Only the sent-confirmation step dismisses on a backdrop tap — while
            the form is open, tapping the sides must not discard what's typed. */}
        {step === 'sent' && <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />}

        <KeyboardAvoidingView
          style={styles.centerWrap}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          pointerEvents="box-none"
        >
          <GlassSurface radius={24} style={styles.card} contentStyle={styles.cardContent}>
            {step === 'form' && <RequestForm onClose={handleClose} onSent={() => setStep('sent')} />}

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
