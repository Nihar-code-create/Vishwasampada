import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS } from '../constants/theme';

// Google Play requires a prominent in-app disclosure *before* an app sends
// the user to grant Accessibility access, spelling out what the service
// reads and what it does with it, with an explicit way to decline. A
// one-line "tap to enable" banner straight into system settings does not
// satisfy that, and an AccessibilityService that monitors every app the
// user opens is exactly the case reviewers look at hardest — so this
// screen, not the banner, is what precedes openAccessibilitySettings().
//
// Rendered as a view inside StrictModeDialog's existing Modal rather than a
// Modal of its own: Android does not reliably deliver touches to a second
// native Modal stacked on the first (same reasoning as the app picker and
// the daily-limit picker).
const POINTS = [
  {
    icon: 'eye-outline',
    title: 'What it sees',
    body:
      'The name of the app currently in the foreground on your device — nothing else. Focus Mode cannot read the contents of any screen, and the service is configured so it is not allowed to (canRetrieveWindowContent is off).',
  },
  {
    icon: 'hand-left-outline',
    title: 'What it does',
    body:
      'When you open an app you chose to restrict — or one whose daily time limit you have used up — Focus Mode sends you back to your home screen. It never acts on any app you have not added yourself.',
  },
  {
    icon: 'bar-chart-outline',
    title: 'What is stored',
    body:
      'How long each app you added stays in the foreground, so Screen Time can show your daily and weekly totals. The list of apps you chose and their limits is saved to your Vishwasampada account so it follows you between devices. Your usage totals stay on this device.',
  },
  {
    icon: 'time-outline',
    title: 'When it runs',
    body:
      'Whenever Focus Mode is switched on, including when Vishwasampada itself is closed — that is what makes blocking work. Turning Focus Mode off, or revoking Accessibility access in Settings, stops it immediately.',
  },
];

export default function AccessibilityDisclosure({ onAccept, onCancel }) {
  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Pressable onPress={onCancel} hitSlop={10}>
          <Ionicons name="arrow-back" size={20} color={COLORS.textPrimary} />
        </Pressable>
        <Text style={styles.title}>Before you enable Focus Mode</Text>
      </View>

      <Text style={styles.intro}>
        Focus Mode needs Android's Accessibility access to block apps. Here is exactly what
        that lets Vishwasampada do.
      </Text>

      <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
        {POINTS.map((point) => (
          <View key={point.title} style={styles.point}>
            <View style={styles.pointIcon}>
              <Ionicons name={point.icon} size={16} color={COLORS.grey300} />
            </View>
            <View style={styles.pointBody}>
              <Text style={styles.pointTitle}>{point.title}</Text>
              <Text style={styles.pointText}>{point.body}</Text>
            </View>
          </View>
        ))}

        <Text style={styles.footnote}>
          Vishwasampada does not use Accessibility access for anything other than Focus Mode
          and Screen Time, and never sells or shares this information.
        </Text>
      </ScrollView>

      <Pressable style={styles.acceptButton} onPress={onAccept}>
        <LinearGradient
          colors={COLORS.indicator}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.acceptFill}
        >
          <Text style={styles.acceptText}>I understand — open Settings</Text>
        </LinearGradient>
      </Pressable>

      <Pressable style={styles.declineButton} onPress={onCancel}>
        <Text style={styles.declineText}>Not now</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    maxHeight: '100%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  title: {
    flex: 1,
    fontFamily: FONTS.bold,
    fontSize: 17,
    color: COLORS.textPrimary,
  },
  intro: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.mutedInk,
    marginBottom: 14,
  },
  list: {
    maxHeight: 320,
  },
  listContent: {
    paddingBottom: 4,
  },
  point: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  pointIcon: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: 'rgba(108,76,241,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pointBody: {
    flex: 1,
  },
  pointTitle: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: COLORS.textPrimary,
    marginBottom: 3,
  },
  pointText: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    lineHeight: 18,
    color: COLORS.mutedInk,
  },
  footnote: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    lineHeight: 16,
    color: COLORS.mutedInk,
    fontStyle: 'italic',
    marginTop: 2,
  },
  acceptButton: {
    borderRadius: 14,
    overflow: 'hidden',
    marginTop: 14,
  },
  acceptFill: {
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  acceptText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#1c1408',
  },
  declineButton: {
    paddingVertical: 12,
    alignItems: 'center',
  },
  declineText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.mutedInk,
  },
});
