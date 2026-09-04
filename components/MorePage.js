import { useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import PinDialog from './PinDialog';
import StrictModeDialog from './StrictModeDialog';
import { COLORS, FONTS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';
import { verifyStrictModePin } from '../lib/strictMode';

const CONTENT_MAX_WIDTH = 640;
const CONTENT_HORIZONTAL_PADDING = 48;
const ROW_GAP = 12;
const CARD_PADDING = 10;
const COLUMNS = 3;

export default function MorePage() {
  const { user, profile } = useAuth();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, CONTENT_MAX_WIDTH) - CONTENT_HORIZONTAL_PADDING;
  const cardWidth = Math.floor((contentWidth - ROW_GAP * (COLUMNS - 1)) / COLUMNS);
  const imageSize = cardWidth - CARD_PADDING * 2;

  const [pinGateOpen, setPinGateOpen] = useState(false);
  const [strictModeOpen, setStrictModeOpen] = useState(false);

  const enabled = !!profile?.strict_mode_enabled;

  const handleOpenStrictMode = () => {
    if (enabled) {
      setPinGateOpen(true);
    } else {
      setStrictModeOpen(true);
    }
  };

  const handleVerifyPin = async (pin) => {
    const { valid, error } = await verifyStrictModePin(user.id, pin);
    if (error) return { error: new Error('Something went wrong. Try again.') };
    if (!valid) return { error: new Error('Incorrect PIN.') };
    setPinGateOpen(false);
    setStrictModeOpen(true);
    return { error: null };
  };

  return (
    <>
      <View style={styles.row}>
        <Pressable style={{ width: cardWidth }} onPress={handleOpenStrictMode}>
          <GlassSurface style={styles.card} contentStyle={styles.cardContent} intensity={45} radius={20}>
            <LinearGradient
              colors={COLORS.placeholder}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={{ width: imageSize, height: imageSize, borderRadius: 18, alignItems: 'center', justifyContent: 'center' }}
            >
              <Ionicons name="shield-checkmark-outline" size={Math.round(imageSize * 0.42)} color="#ffffff" />
            </LinearGradient>
            <Text style={styles.caption}>STRICT MODE</Text>
          </GlassSurface>
        </Pressable>
      </View>

      <PinDialog
        visible={pinGateOpen}
        mode="verify"
        title="Enter Strict Mode PIN"
        subtitle="Enter your 6-digit PIN to continue."
        onSubmit={handleVerifyPin}
        onClose={() => setPinGateOpen(false)}
      />

      <StrictModeDialog visible={strictModeOpen} onClose={() => setStrictModeOpen(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: ROW_GAP,
  },
  card: {
    flex: 1,
  },
  cardContent: {
    padding: CARD_PADDING,
    alignItems: 'center',
  },
  caption: {
    marginTop: 8,
    color: COLORS.textPrimary,
    fontFamily: FONTS.medium,
    fontSize: 12,
    letterSpacing: 0.3,
    textAlign: 'center',
  },
});
