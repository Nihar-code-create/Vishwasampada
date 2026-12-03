import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import BackButton from './BackButton';
import HamburgerButton from './HamburgerButton';
import StreakCard from './StreakCard';
import GiveUpdateDialog from './GiveUpdateDialog';
import { COLORS, FONTS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';

const logo = require('../assets/vishwasampada-logo.png');

function greetingKey() {
  const hour = new Date().getHours();
  if (hour < 12) return 'home.goodMorning';
  if (hour < 17) return 'home.goodAfternoon';
  return 'home.goodEvening';
}

// The Home top row — brand mark + hamburger, floating directly on the fluid
// background (no solid bar behind it in this redesign).
export function HomeHeader({ onMenu }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.row, { paddingTop: insets.top + 14 }]}>
      <Image source={logo} style={styles.badge} />
      <Text style={styles.brandText} numberOfLines={1}>
        VISHWASAMPADA
      </Text>
      <HamburgerButton onPress={onMenu} />
    </View>
  );
}

// The greeting + streak row — first item inside Home's scrollable content,
// not part of the fixed header.
export function HomeGreeting() {
  const { user, profile, isAdmin } = useAuth();
  const { t, fonts } = useLanguage();
  const name = user ? profile?.fullName : null;
  const [giveUpdateOpen, setGiveUpdateOpen] = useState(false);

  return (
    <View style={styles.greetingRow}>
      <View style={styles.greetingText}>
        <Text style={[styles.greetingLine, { fontFamily: fonts.regular }]}>{t(greetingKey())}</Text>
        {!!name && (
          <Text style={styles.nameLine} numberOfLines={1}>
            {name}
          </Text>
        )}
      </View>
      <StreakCard />

      {isAdmin && (
        <Pressable style={styles.giveUpdateButton} onPress={() => setGiveUpdateOpen(true)}>
          <Ionicons name="cloud-upload-outline" size={16} color={COLORS.ink} />
          <Text style={[styles.giveUpdateText, { fontFamily: fonts.semiBold }]} numberOfLines={1}>
            {t('home.giveUpdate')}
          </Text>
        </Pressable>
      )}

      <GiveUpdateDialog visible={giveUpdateOpen} onClose={() => setGiveUpdateOpen(false)} />
    </View>
  );
}

// Every nested screen's header — back arrow only when there's somewhere to
// go back to; menu always on the right.
export function PageHeader({ title, canGoBack, onBack, onMenu }) {
  const insets = useSafeAreaInsets();
  const { fonts } = useLanguage();
  return (
    <View style={[styles.row, { paddingTop: insets.top + 10, paddingBottom: 10 }]}>
      {canGoBack ? <BackButton onPress={onBack} /> : <View style={styles.spacer} />}
      <Text style={[styles.barTitle, { fontFamily: fonts.bold }]} numberOfLines={1}>
        {title}
      </Text>
      <HamburgerButton onPress={onMenu} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
  },
  spacer: {
    width: 44,
    height: 44,
  },
  badge: {
    width: 34,
    height: 34,
    borderRadius: 17,
  },
  brandText: {
    flex: 1,
    fontFamily: FONTS.bold,
    fontSize: 17,
    color: '#ffffff',
    letterSpacing: 0.3,
  },
  barTitle: {
    flex: 1,
    fontFamily: FONTS.bold,
    fontSize: 19,
    color: '#ffffff',
    textAlign: 'center',
  },
  greetingRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 12,
  },
  greetingText: {
    flex: 1,
  },
  greetingLine: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: 'rgba(255,255,255,0.85)',
  },
  giveUpdateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 44,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.9)',
  },
  giveUpdateText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: COLORS.ink,
  },
  nameLine: {
    fontFamily: FONTS.extraBold,
    fontSize: 26,
    color: '#ffffff',
    marginTop: 2,
  },
});
