import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';
import { PRIVACY_POLICY_URL, TERMS_URL } from '../constants/legal';

const NOKTO_URL = 'https://www.nokto.in';

const LEGAL_LINKS = [
  { icon: 'shield-checkmark-outline', title: 'Privacy Policy', url: PRIVACY_POLICY_URL },
  { icon: 'document-text-outline', title: 'Terms & Conditions', url: TERMS_URL },
];

// What a user actually gets from the app — not the tech behind it.
const FEATURES = [
  {
    icon: 'game-controller-outline',
    title: 'Games',
    body: 'Sudoku, memory cards, word scramble, matchsticks and Vedic maths — play right inside the app.',
  },
  {
    icon: 'book-outline',
    title: 'E-Books',
    body: 'A growing library you can read on any device, any time.',
  },
  {
    icon: 'film-outline',
    title: 'Videos',
    body: 'Curated videos, plus a direct link to our YouTube channel.',
  },
  {
    icon: 'images-outline',
    title: 'Gallery',
    body: 'Photos worth keeping, all organised in one place.',
  },
  {
    icon: 'chatbubble-ellipses-outline',
    title: 'Consult a Psychologist',
    body: 'Reach out privately — a psychologist from our team gets back to you after reading your message.',
  },
  {
    icon: 'flash-outline',
    title: 'Save Electricity',
    body: 'Practical, easy tips to bring your home’s power bill down.',
  },
  {
    icon: 'water-outline',
    title: 'Water Reminders',
    body: 'Gentle nudges through the day so you stay hydrated.',
  },
  {
    icon: 'map-outline',
    title: 'Career Planner',
    body: 'Lay out your goals and milestones, stage by stage, and track them over time.',
  },
  {
    icon: 'gift-outline',
    title: 'Gifts & Rewards',
    body: 'Scratch cards and surprises from the team, right in your account.',
  },
  {
    icon: 'notifications-outline',
    title: 'Notices',
    body: 'Stay on top of updates and announcements as they happen.',
  },
  {
    icon: 'language-outline',
    title: 'Multiple Languages',
    body: 'Use the app in the language you’re most comfortable with.',
  },
];

export default function AboutPage() {
  const openNokto = () => Linking.openURL(NOKTO_URL).catch(() => {});
  const openLink = (url) => Linking.openURL(url).catch(() => {});

  return (
    <View style={styles.container}>
      <GlassSurface radius={22} intensity={45} contentStyle={styles.makerCard}>
        <Text style={styles.eyebrow}>MADE BY</Text>
        <Text style={styles.makerName}>Nokto</Text>
        <Text style={styles.bodyText}>
          Vishwasampada is built and looked after by Nokto. Beyond this app, Nokto builds
          websites, apps, automations, and AI agents that can talk to people and other
          systems on your behalf. Learn more about us at{' '}
          <Text style={styles.link} onPress={openNokto}>
            www.nokto.in
          </Text>
          .
        </Text>

        <Pressable style={styles.contactButton} onPress={openNokto}>
          <LinearGradient
            colors={COLORS.indicator}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.contactFill}
          >
            <Ionicons name="globe-outline" size={16} color="#1c1408" />
            <Text style={styles.contactText}>Contact Nokto Team</Text>
          </LinearGradient>
        </Pressable>
      </GlassSurface>

      <GlassSurface radius={22} intensity={45} contentStyle={styles.appCard}>
        <Text style={styles.sectionTitle}>About Vishwasampada</Text>
        <Text style={styles.bodyText}>
          Vishwasampada brings games, books, videos, planning tools and a bit of daily care
          together in one place, so you don’t need a different app for every part of your day.
          Here’s what you’ll find inside:
        </Text>

        <View style={styles.featureList}>
          {FEATURES.map((feature) => (
            <View key={feature.title} style={styles.featureRow}>
              <View style={styles.featureIconWrap}>
                <Ionicons name={feature.icon} size={18} color={COLORS.crimson} />
              </View>
              <View style={styles.featureTextWrap}>
                <Text style={styles.featureTitle}>{feature.title}</Text>
                <Text style={styles.featureBody}>{feature.body}</Text>
              </View>
            </View>
          ))}
        </View>
      </GlassSurface>

      <GlassSurface radius={22} intensity={45} contentStyle={styles.legalCard}>
        <Text style={styles.sectionTitle}>Legal</Text>
        {LEGAL_LINKS.map((item, index) => (
          <Pressable
            key={item.title}
            style={[styles.legalRow, index > 0 && styles.legalRowDivider]}
            onPress={() => openLink(item.url)}
          >
            <Ionicons name={item.icon} size={18} color={COLORS.crimson} />
            <Text style={styles.legalText}>{item.title}</Text>
            <Ionicons name="chevron-forward" size={16} color={COLORS.mutedInk} />
          </Pressable>
        ))}
      </GlassSurface>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 16,
  },
  makerCard: {
    paddingVertical: 20,
    paddingHorizontal: 18,
    gap: 10,
  },
  appCard: {
    paddingVertical: 20,
    paddingHorizontal: 18,
  },
  legalCard: {
    paddingVertical: 20,
    paddingHorizontal: 18,
  },
  legalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
  },
  legalRowDivider: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(0,0,0,0.08)',
  },
  legalText: {
    flex: 1,
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  eyebrow: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    letterSpacing: 1.2,
    color: COLORS.labelPink,
  },
  makerName: {
    fontFamily: FONTS.extraBold,
    fontSize: 22,
    color: COLORS.textPrimary,
    marginTop: -4,
  },
  sectionTitle: {
    fontFamily: FONTS.extraBold,
    fontSize: 18,
    color: COLORS.textPrimary,
    marginBottom: 8,
  },
  bodyText: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    lineHeight: 20,
    color: COLORS.mutedInk,
  },
  link: {
    fontFamily: FONTS.semiBold,
    color: COLORS.crimson,
    textDecorationLine: 'underline',
  },
  contactButton: {
    borderRadius: 14,
    overflow: 'hidden',
    marginTop: 4,
  },
  contactFill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
  },
  contactText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#1c1408',
  },
  featureList: {
    marginTop: 14,
    gap: 14,
  },
  featureRow: {
    flexDirection: 'row',
    gap: 12,
  },
  featureIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(240,24,92,0.1)',
  },
  featureTextWrap: {
    flex: 1,
    gap: 2,
  },
  featureTitle: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  featureBody: {
    fontFamily: FONTS.regular,
    fontSize: 12.5,
    lineHeight: 18,
    color: COLORS.mutedInk,
  },
});
