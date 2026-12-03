import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';
import { fetchRevenueDetail } from '../lib/revenue';
import { formatInr } from '../lib/format';

function formatDate(iso) {
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

// Opened from RevenueDialog by tapping one category — every individual
// transaction in it, newest first.
export default function RevenueDetailDialog({ visible, category, label, onClose }) {
  const [items, setItems] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible || !category) return;
    setLoading(true);
    setError('');
    fetchRevenueDetail(category).then(({ items: data, error: loadError }) => {
      if (loadError) setError(loadError.message || 'Could not load this category.');
      else setItems(data);
      setLoading(false);
    });
  }, [visible, category]);

  if (!visible) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />

      <View style={styles.centerWrap} pointerEvents="box-none">
        <GlassSurface radius={24} style={styles.card} contentStyle={styles.cardContent}>
          <View style={styles.header}>
            <Text style={styles.title}>{label || 'Details'}</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={20} color={COLORS.textPrimary} />
            </Pressable>
          </View>

          {loading && <ActivityIndicator style={styles.loadingSpinner} />}
          {!loading && !!error && <Text style={styles.error}>{error}</Text>}

          {!loading && !error && items && items.length === 0 && (
            <Text style={styles.empty}>No transactions yet.</Text>
          )}

          {!loading && !error && items && items.length > 0 && (
            <ScrollView showsVerticalScrollIndicator={false}>
              {items.map((item, index) => (
                <View key={index} style={styles.row}>
                  <View style={styles.rowTextWrap}>
                    <Text style={styles.rowTitle}>{item.item_title}</Text>
                    <Text style={styles.rowSub}>
                      {item.buyer_name} · {formatDate(item.purchased_at)}
                    </Text>
                  </View>
                  <Text style={styles.rowValue}>{formatInr(item.amount)}</Text>
                </View>
              ))}
            </ScrollView>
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
  title: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
    flex: 1,
    marginRight: 10,
  },
  loadingSpinner: {
    paddingVertical: 24,
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#b91c1c',
  },
  empty: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: 'rgba(0,0,0,0.5)',
    paddingVertical: 16,
    textAlign: 'center',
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
  rowTitle: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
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
    fontSize: 13,
    color: COLORS.textPrimary,
  },
});
