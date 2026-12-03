import { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';
import { CREDIT_PACKS } from '../constants/careerPlannerModels';
import { runPlayPurchase } from '../lib/playBilling';
import {
  createCareerPlannerCreditsPlayOrder,
  verifyCareerPlannerCreditsPlayPurchase,
} from '../lib/careerPlanner';

// Opened both from the Career Planner page header (always available) and
// inline wherever a model's cost exceeds the user's balance. `onPurchased`
// is called with the exact number of credits the server actually added —
// read back from its own response, never assumed from what was picked here.
//
// This used to be a free-text "how many credits?" box, because Razorpay
// could charge whatever number was typed. Google Play can only sell
// products published to it ahead of time, so the same money now buys the
// same credits through a fixed set of packs (see CREDIT_PACKS).
export default function AddCreditsDialog({ visible, onClose, onPurchased }) {
  const [selectedRupees, setSelectedRupees] = useState(null);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState('');

  if (!visible) return null;

  const selectedPack = CREDIT_PACKS.find((pack) => pack.rupees === selectedRupees) ?? null;

  const handleClose = () => {
    if (paying) return;
    onClose();
  };

  const handlePay = async () => {
    setError('');
    if (!selectedPack) {
      setError('Pick a credit pack to continue.');
      return;
    }
    setPaying(true);

    // Credits are the one consumable here: consuming the purchase is what
    // frees the same pack to be bought again next time the balance runs
    // low. A book or video, by contrast, stays owned and is only
    // acknowledged.
    const { result, cancelled, error: purchaseError } = await runPlayPurchase({
      startOrder: () => createCareerPlannerCreditsPlayOrder(selectedPack.rupees),
      verify: (payload) => verifyCareerPlannerCreditsPlayPurchase(selectedPack.rupees, payload),
      consumable: true,
    });
    setPaying(false);

    // The user backed out of the Play sheet — leave the dialog as it was.
    if (cancelled) return;
    if (purchaseError) {
      setError(purchaseError.message || 'Could not complete the payment.');
      return;
    }

    setSelectedRupees(null);
    onPurchased?.(result?.creditsAdded ?? selectedPack.credits);
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={handleClose}>
      <Pressable style={styles.backdrop} onPress={handleClose} />

      <View style={styles.centerWrap} pointerEvents="box-none">
        <GlassSurface radius={24} intensity={100} overlayOpacity={1} style={styles.card} contentStyle={styles.cardContent}>
          <View style={styles.header}>
            <Text style={styles.title}>Add credits</Text>
            <Pressable onPress={handleClose} hitSlop={10} disabled={paying}>
              <Ionicons name="close" size={20} color={COLORS.textPrimary} />
            </Pressable>
          </View>

          <Text style={styles.helperText}>₹100 gets you 250 credits.</Text>

          <Text style={styles.label}>Choose a pack</Text>
          <View style={styles.packList}>
            {CREDIT_PACKS.map((pack) => {
              const selected = pack.rupees === selectedRupees;
              return (
                <Pressable
                  key={pack.rupees}
                  style={[styles.pack, selected && styles.packSelected]}
                  onPress={() => setSelectedRupees(pack.rupees)}
                  disabled={paying}
                >
                  <View style={styles.packCredits}>
                    <Ionicons name="flash" size={16} color={selected ? '#ffffff' : COLORS.textAccent} />
                    <Text style={[styles.packCreditsText, selected && styles.packTextSelected]}>
                      {pack.credits} credits
                    </Text>
                  </View>
                  <Text style={[styles.packPrice, selected && styles.packTextSelected]}>₹{pack.rupees}</Text>
                </Pressable>
              );
            })}
          </View>

          {!!error && <Text style={styles.error}>{error}</Text>}

          <Pressable style={styles.payButton} onPress={handlePay} disabled={paying || !selectedPack}>
            {paying ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <Text style={styles.payButtonText}>Pay{selectedPack ? ` ₹${selectedPack.rupees}` : ''}</Text>
            )}
          </Pressable>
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
    marginBottom: 12,
  },
  title: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  helperText: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: 'rgba(0,0,0,0.55)',
    marginBottom: 16,
  },
  label: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: 'rgba(0,0,0,0.5)',
    marginBottom: 6,
  },
  packList: {
    gap: 8,
    marginBottom: 16,
  },
  pack: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 48,
    borderRadius: 12,
    paddingHorizontal: 14,
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
  packSelected: {
    backgroundColor: COLORS.crimson,
  },
  packCredits: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  packCreditsText: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  packPrice: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  packTextSelected: {
    color: '#ffffff',
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#b91c1c',
    marginBottom: 10,
  },
  payButton: {
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.crimson,
  },
  payButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#ffffff',
  },
});
