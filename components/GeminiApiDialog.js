import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';
import { fetchGeminiQuota, updateGeminiQuota } from '../lib/careerPlanner';

export default function GeminiApiDialog({ visible, onClose }) {
  const [quota, setQuota] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dailyQuotaInput, setDailyQuotaInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (!visible) return;
    setLoading(true);
    setError('');
    setSuccess('');
    fetchGeminiQuota().then(({ quota: data, error: loadError }) => {
      if (loadError) {
        setError(loadError.message || 'Could not load Gemini API usage.');
        setLoading(false);
        return;
      }
      setQuota(data);
      setDailyQuotaInput(String(data.dailyQuota));
      setLoading(false);
    });
  }, [visible]);

  if (!visible) return null;

  const handleSave = async () => {
    setError('');
    setSuccess('');
    const value = Number(dailyQuotaInput);
    if (!Number.isInteger(value) || value < 0) {
      setError('Enter a non-negative whole number.');
      return;
    }
    setSaving(true);
    const { error: saveError } = await updateGeminiQuota(value);
    if (saveError) {
      setSaving(false);
      setError(saveError.message || 'Could not save the quota.');
      return;
    }
    setQuota((q) => ({ ...q, dailyQuota: value, approxRemainingToday: Math.max(0, value - q.usedToday) }));
    setSaving(false);
    setSuccess('Saved.');
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />

      <View style={styles.centerWrap} pointerEvents="box-none">
        <GlassSurface radius={24} intensity={100} overlayOpacity={1} style={styles.card} contentStyle={styles.cardContent}>
          <View style={styles.header}>
            <Text style={styles.title}>Gemini API</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={20} color={COLORS.textPrimary} />
            </Pressable>
          </View>

          {loading && <ActivityIndicator style={styles.loadingSpinner} />}

          {!loading && !!error && !quota && <Text style={styles.error}>{error}</Text>}

          {!loading && quota && (
            <>
              <Text style={styles.helperText}>
                Google's Gemini API doesn't report your remaining quota directly — set your plan's daily
                request limit below (from your Google AI Studio / Cloud Console) to see an approximate
                remaining count.
              </Text>

              <View style={styles.statsRow}>
                <View style={styles.statBox}>
                  <Text style={styles.statValue}>{quota.usedToday}</Text>
                  <Text style={styles.statLabel}>Used today</Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.statValue}>{quota.approxRemainingToday}</Text>
                  <Text style={styles.statLabel}>Approx. remaining today</Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.statValue}>{quota.usedTotal}</Text>
                  <Text style={styles.statLabel}>Used all-time</Text>
                </View>
              </View>

              <Text style={styles.label}>Daily request quota</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. 1500"
                placeholderTextColor="rgba(0,0,0,0.4)"
                keyboardType="number-pad"
                value={dailyQuotaInput}
                onChangeText={setDailyQuotaInput}
              />

              {!!error && <Text style={styles.error}>{error}</Text>}
              {!error && !!success && <Text style={styles.success}>{success}</Text>}

              <Pressable style={styles.saveButton} onPress={handleSave} disabled={saving}>
                {saving ? <ActivityIndicator color="#ffffff" /> : <Text style={styles.saveButtonText}>Save</Text>}
              </Pressable>
            </>
          )}
        </GlassSurface>
      </View>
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
  loadingSpinner: {
    paddingVertical: 24,
  },
  helperText: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: 'rgba(0,0,0,0.55)',
    marginBottom: 16,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 18,
  },
  statBox: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.05)',
  },
  statValue: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  statLabel: {
    fontFamily: FONTS.medium,
    fontSize: 10,
    color: 'rgba(0,0,0,0.5)',
    textAlign: 'center',
    marginTop: 4,
  },
  label: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: 'rgba(0,0,0,0.5)',
    marginBottom: 6,
  },
  input: {
    height: 46,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.06)',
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
  success: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#166534',
    marginBottom: 10,
  },
  saveButton: {
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.crimson,
  },
  saveButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#ffffff',
  },
});
