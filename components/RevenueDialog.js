import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import RevenueDetailDialog from './RevenueDetailDialog';
import { COLORS, FONTS } from '../constants/theme';
import { fetchRevenueSummary } from '../lib/revenue';
import { formatInr } from '../lib/format';

// Mod-only (see SettingsPage). "Paid" totals are computed from the actual
// access/topup tables, joined to the content's *current* price — the
// best available estimate, since none of those tables store what was
// actually paid at purchase time (see getRevenueSummary in the Lambda).
// "Pending"/"failed" only reflect activity since payment_orders started
// being recorded — nothing tracked attempted orders before that.
export default function RevenueDialog({ visible, onClose }) {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [openCategory, setOpenCategory] = useState(null);

  const load = async (isRefresh) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');
    const { summary: data, error: loadError } = await fetchRevenueSummary();
    if (loadError) {
      setError(loadError.message || 'Could not load revenue.');
    } else {
      setSummary(data);
    }
    setLoading(false);
    setRefreshing(false);
  };

  useEffect(() => {
    if (!visible) return;
    load(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  if (!visible) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />

      <View style={styles.centerWrap} pointerEvents="box-none">
        <GlassSurface radius={24} style={styles.card} contentStyle={styles.cardContent}>
          <View style={styles.header}>
            <Text style={styles.title}>Revenue</Text>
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

          {!loading && !!error && !summary && <Text style={styles.error}>{error}</Text>}

          {!loading && summary && (
            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={styles.totalCard}>
                <Text style={styles.totalLabel}>Total earned (paid)</Text>
                <Text style={styles.totalValue}>{formatInr(summary.grandTotalPaid)}</Text>
              </View>

              {summary.categories.map((cat) => (
                <Pressable key={cat.key} style={styles.row} onPress={() => setOpenCategory(cat.key)}>
                  <View style={styles.rowTextWrap}>
                    <Text style={styles.rowLabel}>{cat.label}</Text>
                    <Text style={styles.rowSub}>
                      {cat.paidCount} paid
                      {cat.pendingCount ? ` · ${cat.pendingCount} pending` : ''}
                      {cat.failedCount ? ` · ${cat.failedCount} failed` : ''}
                    </Text>
                  </View>
                  <Text style={styles.rowValue}>{formatInr(cat.paidTotal)}</Text>
                  <Ionicons name="chevron-forward" size={18} color="rgba(0,0,0,0.35)" />
                </Pressable>
              ))}

              <Text style={styles.footnote}>
                Paid totals use each item's current price — editing a price after it was bought can
                skew the historical figure slightly. Pending/failed tracking only started when this
                dashboard was added, so it won't include anything from before then.
              </Text>
            </ScrollView>
          )}
        </GlassSurface>
      </View>

      <RevenueDetailDialog
        visible={!!openCategory}
        category={openCategory}
        label={summary?.categories.find((c) => c.key === openCategory)?.label}
        onClose={() => setOpenCategory(null)}
      />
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
    maxWidth: 420,
    maxHeight: '80%',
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
  error: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#b91c1c',
  },
  totalCard: {
    alignItems: 'center',
    paddingVertical: 16,
    borderRadius: 14,
    backgroundColor: 'rgba(212,175,55,0.16)',
    marginBottom: 14,
  },
  totalLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: 'rgba(0,0,0,0.5)',
    marginBottom: 4,
  },
  totalValue: {
    fontFamily: FONTS.extraBold,
    fontSize: 24,
    color: COLORS.textPrimary,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0,0,0,0.08)',
  },
  rowTextWrap: {
    flex: 1,
  },
  rowLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  rowSub: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: 'rgba(0,0,0,0.5)',
    marginTop: 2,
  },
  rowValue: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  footnote: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    lineHeight: 16,
    color: 'rgba(0,0,0,0.45)',
    marginTop: 14,
  },
});
