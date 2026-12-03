import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import GiftUsersDialog from './GiftUsersDialog';
import GeminiApiDialog from './GeminiApiDialog';
import ManageSchoolsDialog from './ManageSchoolsDialog';
import AwsUsageDialog from './AwsUsageDialog';
import RevenueDialog from './RevenueDialog';
import LanguageDialog from './LanguageDialog';
import ChangePasswordDialog from './ChangePasswordDialog';
import DataStorageDialog from './DataStorageDialog';
import NotificationSettingsDialog from './NotificationSettingsDialog';
import { COLORS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';

export default function SettingsPage({ onNavigate }) {
  const { user, isAdmin } = useAuth();
  const { t, fonts } = useLanguage();
  const [giftUsersOpen, setGiftUsersOpen] = useState(false);
  const [geminiApiOpen, setGeminiApiOpen] = useState(false);
  const [manageSchoolsOpen, setManageSchoolsOpen] = useState(false);
  const [awsUsageOpen, setAwsUsageOpen] = useState(false);
  const [revenueOpen, setRevenueOpen] = useState(false);
  const [languageOpen, setLanguageOpen] = useState(false);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [dataStorageOpen, setDataStorageOpen] = useState(false);
  const [notificationSettingsOpen, setNotificationSettingsOpen] = useState(false);

  return (
    <View style={styles.row}>
      {/* Visible to every user, signed in or not — this is a device-level
          UI preference, not an account setting, so it isn't gated by
          isAdmin like the cards below it. */}
      <Pressable style={styles.cardWrap} onPress={() => setLanguageOpen(true)}>
        <GlassSurface style={styles.card} contentStyle={styles.cardContent} intensity={45} radius={20}>
          <LinearGradient
            colors={['#5CC8FF', '#0EA5E9']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.iconWrap}
          >
            <Ionicons name="language-outline" size={26} color="#ffffff" />
          </LinearGradient>
          <Text style={[styles.caption, { fontFamily: fonts.medium }]}>{t('settings.language')}</Text>
        </GlassSurface>
      </Pressable>

      <Pressable style={styles.cardWrap} onPress={() => setDataStorageOpen(true)}>
        <GlassSurface style={styles.card} contentStyle={styles.cardContent} intensity={45} radius={20}>
          <LinearGradient
            colors={[COLORS.mango, COLORS.crimson]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.iconWrap}
          >
            <Ionicons name="folder-outline" size={26} color="#ffffff" />
          </LinearGradient>
          <Text style={[styles.caption, { fontFamily: fonts.medium }]}>{t('settings.dataStorage')}</Text>
        </GlassSurface>
      </Pressable>

      <Pressable style={styles.cardWrap} onPress={() => setNotificationSettingsOpen(true)}>
        <GlassSurface style={styles.card} contentStyle={styles.cardContent} intensity={45} radius={20}>
          <LinearGradient
            colors={[COLORS.crimson, COLORS.rose]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.iconWrap}
          >
            <Ionicons name="notifications-outline" size={26} color="#ffffff" />
          </LinearGradient>
          <Text style={[styles.caption, { fontFamily: fonts.medium }]}>{t('settings.notifications')}</Text>
        </GlassSurface>
      </Pressable>

      {!!user && (
        <Pressable style={styles.cardWrap} onPress={() => setChangePasswordOpen(true)}>
          <GlassSurface style={styles.card} contentStyle={styles.cardContent} intensity={45} radius={20}>
            <LinearGradient
              colors={[COLORS.deepMaroon, COLORS.labelPink]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.iconWrap}
            >
              <Ionicons name="key-outline" size={26} color="#ffffff" />
            </LinearGradient>
            <Text style={[styles.caption, { fontFamily: fonts.medium }]}>{t('settings.changePassword')}</Text>
          </GlassSurface>
        </Pressable>
      )}

      {isAdmin && (
        <>
          <Pressable style={styles.cardWrap} onPress={() => onNavigate?.('tutorRequests')}>
            <GlassSurface style={styles.card} contentStyle={styles.cardContent} intensity={45} radius={20}>
              <LinearGradient
                colors={[COLORS.crimson, COLORS.rose]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.iconWrap}
              >
                <Ionicons name="id-card-outline" size={26} color="#ffffff" />
              </LinearGradient>
              <Text style={[styles.caption, { fontFamily: fonts.medium }]}>{t('settings.tutorRequests')}</Text>
            </GlassSurface>
          </Pressable>

          <Pressable style={styles.cardWrap} onPress={() => setGiftUsersOpen(true)}>
            <GlassSurface style={styles.card} contentStyle={styles.cardContent} intensity={45} radius={20}>
              <LinearGradient
                colors={[COLORS.violet, COLORS.jade]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.iconWrap}
              >
                <Ionicons name="gift-outline" size={26} color="#ffffff" />
              </LinearGradient>
              <Text style={[styles.caption, { fontFamily: fonts.medium }]}>{t('settings.giftUsers')}</Text>
            </GlassSurface>
          </Pressable>

          <Pressable style={styles.cardWrap} onPress={() => setGeminiApiOpen(true)}>
            <GlassSurface style={styles.card} contentStyle={styles.cardContent} intensity={45} radius={20}>
              <LinearGradient
                colors={[COLORS.jade, COLORS.jadeLight]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.iconWrap}
              >
                <Ionicons name="sparkles-outline" size={26} color="#ffffff" />
              </LinearGradient>
              <Text style={[styles.caption, { fontFamily: fonts.medium }]}>{t('settings.geminiApi')}</Text>
            </GlassSurface>
          </Pressable>

          <Pressable style={styles.cardWrap} onPress={() => setManageSchoolsOpen(true)}>
            <GlassSurface style={styles.card} contentStyle={styles.cardContent} intensity={45} radius={20}>
              <LinearGradient
                colors={[COLORS.mango, COLORS.saffron]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.iconWrap}
              >
                <Ionicons name="school-outline" size={26} color="#ffffff" />
              </LinearGradient>
              <Text style={[styles.caption, { fontFamily: fonts.medium }]}>Schools</Text>
            </GlassSurface>
          </Pressable>

          <Pressable style={styles.cardWrap} onPress={() => setAwsUsageOpen(true)}>
            <GlassSurface style={styles.card} contentStyle={styles.cardContent} intensity={45} radius={20}>
              <LinearGradient
                colors={['#FF9900', '#232F3E']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.iconWrap}
              >
                <Ionicons name="cloud-outline" size={26} color="#ffffff" />
              </LinearGradient>
              <Text style={[styles.caption, { fontFamily: fonts.medium }]}>AWS</Text>
            </GlassSurface>
          </Pressable>

          <Pressable style={styles.cardWrap} onPress={() => setRevenueOpen(true)}>
            <GlassSurface style={styles.card} contentStyle={styles.cardContent} intensity={45} radius={20}>
              <LinearGradient
                colors={[COLORS.jade, COLORS.mango]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.iconWrap}
              >
                <Ionicons name="cash-outline" size={26} color="#ffffff" />
              </LinearGradient>
              <Text style={[styles.caption, { fontFamily: fonts.medium }]}>Revenue</Text>
            </GlassSurface>
          </Pressable>
        </>
      )}

      <LanguageDialog visible={languageOpen} onClose={() => setLanguageOpen(false)} />

      <DataStorageDialog visible={dataStorageOpen} onClose={() => setDataStorageOpen(false)} />

      <NotificationSettingsDialog
        visible={notificationSettingsOpen}
        onClose={() => setNotificationSettingsOpen(false)}
      />

      <ChangePasswordDialog visible={changePasswordOpen} onClose={() => setChangePasswordOpen(false)} />

      <GiftUsersDialog visible={giftUsersOpen} onClose={() => setGiftUsersOpen(false)} />

      <GeminiApiDialog visible={geminiApiOpen} onClose={() => setGeminiApiOpen(false)} />

      <ManageSchoolsDialog visible={manageSchoolsOpen} onClose={() => setManageSchoolsOpen(false)} />

      <AwsUsageDialog visible={awsUsageOpen} onClose={() => setAwsUsageOpen(false)} />

      <RevenueDialog visible={revenueOpen} onClose={() => setRevenueOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  cardWrap: {
    width: 96,
  },
  card: {
    flex: 1,
  },
  cardContent: {
    padding: 10,
    alignItems: 'center',
  },
  iconWrap: {
    width: 60,
    height: 60,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  caption: {
    marginTop: 8,
    color: COLORS.textPrimary,
    fontSize: 12,
    letterSpacing: 0.3,
    textAlign: 'center',
  },
});
