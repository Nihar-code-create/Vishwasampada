import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';
import { fetchAwsUsage, updateAwsBudget } from '../lib/awsUsage';
import { formatInr } from '../lib/format';

function formatUsd(amount) {
  return `$${Number(amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// "Just now" / "12m ago" / "3h ago" — fetchedAt is always recent (the
// cache tops out at an hour old server-side), so nothing coarser than
// hours is needed.
function formatAgo(iso) {
  const ms = Date.now() - new Date(iso).getTime();
  const mins = Math.round(ms / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  return `${Math.round(mins / 60)}h ago`;
}

// Mod-only (see SettingsPage) view of this AWS account's actual spend.
// "Live" within AWS's own limits: Cost Explorer's figures only refresh
// about once every 24 hours on AWS's side, and the backend additionally
// caches its own call for up to an hour (each real Cost Explorer request
// costs $0.01) — Refresh here re-asks the backend, which still returns
// the cached figure if it's under an hour old. "Remaining" is the typed-in
// budget below minus actual spend — not a real AWS credit balance, which
// isn't exposed via a simple API for this account.
export default function AwsUsageDialog({ visible, onClose }) {
  const [usage, setUsage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [budgetInput, setBudgetInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState('');

  const load = async (isRefresh) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');
    const { usage: data, error: loadError } = await fetchAwsUsage();
    if (loadError) {
      setError(loadError.message || 'Could not load AWS usage.');
    } else {
      setUsage(data);
      setBudgetInput(String(data.budgetUsd));
    }
    setLoading(false);
    setRefreshing(false);
  };

  useEffect(() => {
    if (!visible) return;
    setSuccess('');
    load(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  if (!visible) return null;

  const handleSaveBudget = async () => {
    setError('');
    setSuccess('');
    const value = Number(budgetInput);
    if (!Number.isFinite(value) || value < 0) {
      setError('Enter a non-negative dollar amount.');
      return;
    }
    setSaving(true);
    const { error: saveError } = await updateAwsBudget(value);
    setSaving(false);
    if (saveError) {
      setError(saveError.message || 'Could not save the budget.');
      return;
    }
    setUsage((u) => ({
      ...u,
      budgetUsd: value,
      remainingUsd: value - u.spendUsd,
      remainingInr: (value - u.spendUsd) * u.fxRate,
    }));
    setSuccess('Saved.');
  };

  const remainingPositive = usage ? usage.remainingUsd >= 0 : true;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />

      <View style={styles.centerWrap} pointerEvents="box-none">
        <GlassSurface radius={24} intensity={100} overlayOpacity={1} style={styles.card} contentStyle={styles.cardContent}>
          <View style={styles.header}>
            <Text style={styles.title}>AWS</Text>
            <View style={styles.headerActions}>
              <Pressable onPress={() => load(true)} hitSlop={10} disabled={loading || refreshing}>
                {refreshing ? (
                  <ActivityIndicator size="small" color={COLORS.textPrimary} />
                ) : (
                  <Ionicons name="refresh-outline" size={20} color={COLORS.textPrimary} />
                )}
              </Pressable>
              <Pressable onPress={onClose} hitSlop={10}>
                <Ionicons name="close" size={20} color={COLORS.textPrimary} />
              </Pressable>
            </View>
          </View>

          {loading && <ActivityIndicator style={styles.loadingSpinner} />}

          {!loading && !!error && !usage && <Text style={styles.error}>{error}</Text>}

          {!loading && usage && (
            <>
              <Text style={styles.helperText}>
                Actual AWS spend so far this month, from Cost Explorer. AWS only refreshes this figure about
                once a day, so treat it as "as of recently" rather than second-by-second — updated{' '}
                {formatAgo(usage.fetchedAt)}.
              </Text>

              <View style={styles.statsRow}>
                <View style={styles.statBox}>
                  <Text style={styles.statValue}>{formatUsd(usage.spendUsd)}</Text>
                  <Text style={styles.statLabel}>Spent this month</Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.statValue}>{formatInr(usage.spendInr)}</Text>
                  <Text style={styles.statLabel}>In rupees</Text>
                </View>
              </View>

              <View style={[styles.remainingCard, { backgroundColor: remainingPositive ? 'rgba(22,101,52,0.08)' : 'rgba(185,28,28,0.08)' }]}>
                <Text style={styles.remainingLabel}>
                  {remainingPositive ? 'Left in this month’s budget' : 'Over this month’s budget'}
                </Text>
                <Text style={[styles.remainingValue, { color: remainingPositive ? '#166534' : '#b91c1c' }]}>
                  {formatUsd(Math.abs(usage.remainingUsd))}
                </Text>
                <Text style={[styles.remainingSub, { color: remainingPositive ? '#166534' : '#b91c1c' }]}>
                  {formatInr(Math.abs(usage.remainingInr))}
                </Text>
              </View>

              <Text style={styles.label}>Monthly budget (USD)</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. 50"
                placeholderTextColor="rgba(0,0,0,0.4)"
                keyboardType="decimal-pad"
                value={budgetInput}
                onChangeText={setBudgetInput}
              />

              {!!error && <Text style={styles.error}>{error}</Text>}
              {!error && !!success && <Text style={styles.success}>{success}</Text>}

              <Pressable style={styles.saveButton} onPress={handleSaveBudget} disabled={saving}>
                {saving ? <ActivityIndicator color="#ffffff" /> : <Text style={styles.saveButtonText}>Save Budget</Text>}
              </Pressable>

              <Text style={styles.footnote}>
                "Remaining" is this budget minus actual spend — AWS doesn't expose a real credit balance for
                this account, so it isn't that.
              </Text>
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
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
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
    marginBottom: 14,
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
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  statLabel: {
    fontFamily: FONTS.medium,
    fontSize: 10,
    color: 'rgba(0,0,0,0.5)',
    textAlign: 'center',
    marginTop: 4,
  },
  remainingCard: {
    alignItems: 'center',
    paddingVertical: 16,
    borderRadius: 14,
    marginBottom: 18,
  },
  remainingLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    letterSpacing: 0.4,
    color: 'rgba(0,0,0,0.55)',
    marginBottom: 6,
  },
  remainingValue: {
    fontFamily: FONTS.bold,
    fontSize: 22,
  },
  remainingSub: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    marginTop: 2,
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
  footnote: {
    marginTop: 12,
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: 'rgba(0,0,0,0.4)',
    textAlign: 'center',
  },
});
