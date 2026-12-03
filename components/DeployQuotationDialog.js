import { useEffect, useState } from 'react';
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
import { COLORS, FONTS } from '../constants/theme';
import { deployDirectorQuote } from '../lib/directorQuotes';

const MAX_LENGTH = 500;

export default function DeployQuotationDialog({ visible, onClose, onDeployed }) {
  const [quoteText, setQuoteText] = useState('');
  const [deploying, setDeploying] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (visible) {
      setQuoteText('');
      setError('');
    }
  }, [visible]);

  if (!visible) return null;

  const handleDeploy = async () => {
    const trimmed = quoteText.trim();
    if (!trimmed) {
      setError('Write your quotation first.');
      return;
    }
    setDeploying(true);
    setError('');
    const { error: deployError } = await deployDirectorQuote(trimmed);
    setDeploying(false);
    if (deployError) {
      setError(deployError.message || 'Could not deploy your quotation. Please try again.');
      return;
    }
    onDeployed();
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalRoot}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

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
              <Text style={styles.title}>Deploy quotation</Text>
              <Pressable onPress={onClose} hitSlop={10}>
                <Ionicons name="close" size={20} color={COLORS.textPrimary} />
              </Pressable>
            </View>

            <Text style={styles.warning}>
              Your quotation will be displayed across all users and schools.
            </Text>

            <TextInput
              style={styles.input}
              placeholder="Write your quotation..."
              placeholderTextColor="rgba(0,0,0,0.4)"
              value={quoteText}
              onChangeText={(text) => setQuoteText(text.slice(0, MAX_LENGTH))}
              multiline
              autoFocus
            />
            <Text style={styles.counter}>{quoteText.trim().length}/{MAX_LENGTH}</Text>

            {!!error && <Text style={styles.error}>{error}</Text>}

            <Pressable style={styles.deployButton} onPress={handleDeploy} disabled={deploying}>
              <LinearGradient
                colors={COLORS.indicator}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.deployFill}
              >
                {deploying ? <ActivityIndicator color="#1c1408" /> : <Text style={styles.deployText}>Deploy</Text>}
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
    marginBottom: 10,
  },
  title: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  warning: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.crimson,
    marginBottom: 14,
  },
  input: {
    minHeight: 100,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.04)',
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.18)',
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.textPrimary,
    textAlignVertical: 'top',
  },
  counter: {
    marginTop: 4,
    alignSelf: 'flex-end',
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: 'rgba(0,0,0,0.4)',
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#b91c1c',
    marginTop: 6,
  },
  deployButton: {
    marginTop: 12,
    borderRadius: 14,
    overflow: 'hidden',
  },
  deployFill: {
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deployText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#1c1408',
  },
});
