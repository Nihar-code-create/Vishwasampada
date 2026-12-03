import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import PinDialog from './PinDialog';
import StrictModeDialog from './StrictModeDialog';
import SaveElectricityDialog from './SaveElectricityDialog';
import ScreenTimeDialog from './ScreenTimeDialog';
import WaterReminderDialog from './WaterReminderDialog';
import CareerPlannerPage from './CareerPlannerPage';
import { COLORS } from '../constants/theme';
import { MORE_FEATURES } from '../constants/moreFeatures';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { verifyStrictModePin } from '../lib/strictMode';

const CONTENT_MAX_WIDTH = 640;
const CONTENT_HORIZONTAL_PADDING = 48;
const ROW_GAP = 12;
const CARD_PADDING = 10;
const COLUMNS = 3;

// Pads a short last row with invisible flex spacers (rather than
// stretching its tiles) so every card stays the same size regardless of
// how many cards there are — same approach as ServiceGrid.js.
function chunkIntoRows(items, size) {
  const rows = [];
  for (let i = 0; i < items.length; i += size) {
    const row = items.slice(i, i + size);
    while (row.length < size) row.push(null);
    rows.push(row);
  }
  return rows;
}

// Opens the matching dialog for an auto-open request coming from outside
// MorePage (the Home "Unique Features" row) — kept as a lookup rather than
// baked into MORE_FEATURES since the setters only exist once this
// component has mounted.
export default function MorePage({ autoOpenKey, onAutoOpenHandled, onNavigate }) {
  const { user, profile, canViewUsers } = useAuth();
  const { t, fonts } = useLanguage();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, CONTENT_MAX_WIDTH) - CONTENT_HORIZONTAL_PADDING;
  const cardWidth = Math.floor((contentWidth - ROW_GAP * (COLUMNS - 1)) / COLUMNS);
  const imageSize = cardWidth - CARD_PADDING * 2;

  const [pinGateOpen, setPinGateOpen] = useState(false);
  const [strictModeOpen, setStrictModeOpen] = useState(false);
  const [saveElectricityOpen, setSaveElectricityOpen] = useState(false);
  const [screenTimeOpen, setScreenTimeOpen] = useState(false);
  const [waterRemindersOpen, setWaterRemindersOpen] = useState(false);
  const [careerPlannerOpen, setCareerPlannerOpen] = useState(false);

  const enabled = !!profile?.strict_mode_enabled;

  // Focus Mode's own card doesn't just open its dialog — if it's already
  // on, opening the dialog (where it can be turned back off) requires the
  // PIN first; only the first-time setup skips straight to the dialog.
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

  const openers = {
    strictMode: handleOpenStrictMode,
    saveElectricity: setSaveElectricityOpen,
    screenTime: setScreenTimeOpen,
    waterReminders: setWaterRemindersOpen,
    careerPlanner: setCareerPlannerOpen,
  };

  useEffect(() => {
    if (!autoOpenKey) return;
    openers[autoOpenKey]?.(true);
    onAutoOpenHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpenKey]);

  const cards = MORE_FEATURES.map((feature) => ({
    key: feature.key,
    caption: t(feature.captionKey),
    icon: feature.icon,
    iconColor: feature.iconColor || '#ffffff',
    gradient: feature.gradient,
    onPress: () => openers[feature.key]?.(true),
  }));
  // Navigates to the Users page instead of opening a dialog, so it's built
  // separately from the MORE_FEATURES/openers mechanism above rather than
  // folded into it. Moved here from Settings (where it was mod-only) —
  // every role except student can browse the directory here; only a mod
  // can actually edit a role/restriction or delete an account once inside
  // (see UserDetailDialog's own isAdmin gate) and only a mod sees the
  // Summary button (see UsersPage).
  if (canViewUsers) {
    cards.push({
      key: 'users',
      caption: t('settings.users'),
      icon: 'people-outline',
      iconColor: '#ffffff',
      gradient: [COLORS.mango, COLORS.saffron],
      onPress: () => onNavigate?.('users'),
    });
  }
  const rows = chunkIntoRows(cards, COLUMNS);

  return (
    <>
      {rows.map((row, rowIndex) => (
        <View key={rowIndex} style={styles.row}>
          {row.map((card, index) =>
            card ? (
              <Pressable key={card.key} style={{ width: cardWidth }} onPress={card.onPress}>
                <GlassSurface style={styles.card} contentStyle={styles.cardContent} radius={20}>
                  <LinearGradient
                    colors={card.gradient}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={{
                      width: imageSize,
                      height: imageSize,
                      borderRadius: 18,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Ionicons name={card.icon} size={Math.round(imageSize * 0.42)} color={card.iconColor} />
                  </LinearGradient>
                  <Text style={[styles.caption, { fontFamily: fonts.medium }]}>{card.caption}</Text>
                </GlassSurface>
              </Pressable>
            ) : (
              <View key={`spacer-${index}`} style={{ width: cardWidth }} />
            )
          )}
        </View>
      ))}

      <PinDialog
        visible={pinGateOpen}
        mode="verify"
        title="Enter Focus Mode PIN"
        subtitle="Enter your 6-digit PIN to continue."
        onSubmit={handleVerifyPin}
        onClose={() => setPinGateOpen(false)}
      />

      <StrictModeDialog visible={strictModeOpen} onClose={() => setStrictModeOpen(false)} />

      <SaveElectricityDialog visible={saveElectricityOpen} onClose={() => setSaveElectricityOpen(false)} />

      <ScreenTimeDialog visible={screenTimeOpen} onClose={() => setScreenTimeOpen(false)} />

      <WaterReminderDialog visible={waterRemindersOpen} onClose={() => setWaterRemindersOpen(false)} />

      <CareerPlannerPage visible={careerPlannerOpen} onClose={() => setCareerPlannerOpen(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: ROW_GAP,
    marginBottom: ROW_GAP,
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
    fontSize: 12,
    letterSpacing: 0.3,
    textAlign: 'center',
  },
});
