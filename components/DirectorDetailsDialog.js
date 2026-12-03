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
import { updateDirectorDetails } from '../lib/profile';

// Asked once, the first time a director tries to deploy a quotation, and
// re-openable any time after via "Edit details" — see QuoteOfDay.js. These
// are independent of the director's own account fullName/schoolName since
// they may want a different public byline on their quotations.
export default function DirectorDetailsDialog({ visible, initialDisplayName, initialSchoolName, onClose, onSaved }) {
  const [displayName, setDisplayName] = useState('');
  const [schoolName, setSchoolName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (visible) {
      setDisplayName(initialDisplayName ?? '');
      setSchoolName(initialSchoolName ?? '');
      setError('');
    }
  }, [visible, initialDisplayName, initialSchoolName]);

  if (!visible) return null;

  const handleSave = async () => {
    const trimmedName = displayName.trim();
    const trimmedSchool = schoolName.trim();
    if (!trimmedName) {
      setError('Enter the display name you want shown.');
      return;
    }
    if (!trimmedSchool) {
      setError('Enter the school name you want shown.');
      return;
    }
    setSaving(true);
    setError('');
    const { error: saveError } = await updateDirectorDetails(trimmedName, trimmedSchool);
    setSaving(false);
    if (saveError) {
      setError(saveError.message || 'Could not save your details. Please try again.');
      return;
    }
    onSaved();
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
              <Text style={styles.title}>Your quotation details</Text>
              <Pressable onPress={onClose} hitSlop={10}>
                <Ionicons name="close" size={20} color={COLORS.textPrimary} />
              </Pressable>
            </View>
            <Text style={styles.subtitle}>
              This is the name and school shown under every quotation you deploy.
            </Text>

            <Text style={styles.label}>Display name</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Mrs. Kavitha Rao"
              placeholderTextColor="rgba(0,0,0,0.4)"
              value={displayName}
              onChangeText={setDisplayName}
              autoFocus
            />

            <Text style={styles.label}>School name</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Vishwa Sampada Public School"
              placeholderTextColor="rgba(0,0,0,0.4)"
              value={schoolName}
              onChangeText={setSchoolName}
            />

            {!!error && <Text style={styles.error}>{error}</Text>}

            <Pressable style={styles.saveButton} onPress={handleSave} disabled={saving}>
              <LinearGradient
                colors={COLORS.indicator}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.saveFill}
              >
                {saving ? <ActivityIndicator color="#1c1408" /> : <Text style={styles.saveText}>Save</Text>}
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
    marginBottom: 6,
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
    marginBottom: 16,
  },
  label: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: 'rgba(0,0,0,0.5)',
    marginBottom: 6,
  },
  input: {
    height: 46,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.04)',
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.18)',
    paddingHorizontal: 14,
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.textPrimary,
    marginBottom: 14,
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#b91c1c',
    marginBottom: 10,
  },
  saveButton: {
    marginTop: 4,
    borderRadius: 14,
    overflow: 'hidden',
  },
  saveFill: {
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#1c1408',
  },
});
