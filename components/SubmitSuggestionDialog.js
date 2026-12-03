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
import { sendSuggestion } from '../lib/suggestions';

// Opened by the "New Suggestion" button on the Suggestions page. Simpler
// than ConsultPsychologistDialog — one field, no review step, just a
// brief "Sent" confirmation once it's submitted.
export default function SubmitSuggestionDialog({ visible, onClose }) {
  const { user } = useAuth();
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (visible) {
      setMessage('');
      setSending(false);
      setSent(false);
      setError('');
    }
  }, [visible]);

  if (!visible) return null;

  const handleClose = () => {
    onClose();
  };

  const handleSend = async () => {
    if (!message.trim()) {
      setError('Please enter a suggestion.');
      return;
    }
    setSending(true);
    setError('');
    const { error: sendError } = await sendSuggestion(message.trim());
    setSending(false);
    if (sendError) {
      setError(sendError.message || 'Could not send your suggestion. Please try again.');
      return;
    }
    setSent(true);
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={handleClose}>
      <View style={styles.modalRoot}>
        {sent && <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />}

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
                <Text style={styles.sentTitle}>Thanks!</Text>
                <Text style={styles.sentMessage}>Your suggestion has been sent to our team.</Text>
                <Pressable style={[styles.sendButton, styles.sentDoneButton]} onPress={handleClose}>
                  <LinearGradient colors={COLORS.indicator} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.sendFill}>
                    <Text style={styles.sendText}>Done</Text>
                  </LinearGradient>
                </Pressable>
              </View>
            ) : (
              <>
                <View style={styles.header}>
                  <Pressable onPress={handleClose} hitSlop={10} style={styles.backButton}>
                    <Ionicons name="chevron-back" size={22} color={COLORS.textPrimary} />
                  </Pressable>
                  <Text style={styles.title}>New Suggestion</Text>
                  <View style={styles.backButton} />
                </View>

                {!user ? (
                  <SignInPrompt message="Sign in to send a suggestion." />
                ) : (
                  <ScrollView keyboardShouldPersistTaps="handled" style={styles.fieldsScroll}>
                    <TextInput
                      style={[styles.input, styles.messageInput]}
                      placeholder="What should we add or improve?"
                      placeholderTextColor="rgba(0,0,0,0.4)"
                      value={message}
                      onChangeText={setMessage}
                      multiline
                    />

                    {!!error && <Text style={styles.error}>{error}</Text>}

                    <Pressable style={styles.sendButton} onPress={handleSend} disabled={sending}>
                      <LinearGradient colors={COLORS.indicator} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.sendFill}>
                        {sending ? <ActivityIndicator color="#1c1408" /> : <Text style={styles.sendText}>Send</Text>}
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
  messageInput: {
    height: 140,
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
