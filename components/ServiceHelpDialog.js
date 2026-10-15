import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';

const FAQ = [
  {
    q: 'What are Live Service, Available Service, and Unavailable Service?',
    a: 'These are the three sections services are grouped into. Live Service is for something happening now or ongoing. Available Service is for something you can request, register for, or join anytime. Unavailable Service means it is temporarily closed — its button is disabled until a mod reopens it.',
  },
  {
    q: 'What does the button on a service do?',
    a: '"Request Service" sends your interest straight to the mod — the button then changes to "Requested" so you know it went through. "Register" opens a Google Form where you fill in your details. "Join Group" opens a WhatsApp invite link so you can join directly.',
  },
  {
    q: 'I tapped "Request Service" — what happens next?',
    a: 'Your request is recorded immediately. A mod can see everyone who requested that service and will follow up with you directly — there is nothing further to do on your end.',
  },
  {
    q: 'Why is the button greyed out on a service?',
    a: 'Either that service is marked Unavailable, or (for Request Service only) you have already requested it. Check back later — a mod can move it back to Live or Available at any time.',
  },
  {
    q: 'I did not get a WhatsApp or Google Form link to open — what should I do?',
    a: "That service hasn't been set up correctly on the mod's side. Let a mod know so they can add the missing link.",
  },
  {
    q: '(Mods) How do I add a new service?',
    a: 'Tap "Create Service" at the top of the Live Service or Available Service section. Upload a square cover photo, add a name and description, choose which section it belongs in, and pick a button type — if you choose Register or Join Group, paste the Google Form or WhatsApp invite link when asked.',
  },
  {
    q: '(Mods) How do I edit, move, or remove a service?',
    a: 'Open the service and tap the pencil icon. You can change any of its details there, including moving it between sections or switching its button type — Delete is at the bottom of that same screen.',
  },
  {
    q: '(Mods) Can I format a service’s description?',
    a: 'Yes — wrap text in *asterisks* for bold, -dashes- for italic, *-both-* for bold and italic together, and _underscores_ for underline. These apply only inside the description on the service’s detail page.',
  },
];

// A plain-View overlay, not a Modal — opened directly from ServicesPage
// (which has no Modal of its own), so this is fine as-is; see
// HomeBannerDisplay/ConfirmDialog for the opposite case where that would
// actually be a problem.
export default function ServiceHelpDialog({ visible, onClose }) {
  if (!visible) return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />

      <View style={styles.centerWrap} pointerEvents="box-none">
        <GlassSurface
          radius={24}
          intensity={100}
          overlayOpacity={1}
          style={styles.card}
          contentStyle={styles.cardContent}
        >
          <View style={styles.header}>
            <Text style={styles.title}>Services — Help</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={20} color={COLORS.textPrimary} />
            </Pressable>
          </View>

          <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
            {FAQ.map((item) => (
              <View key={item.q} style={styles.item}>
                <Text style={styles.question}>{item.q}</Text>
                <Text style={styles.answer}>{item.a}</Text>
              </View>
            ))}
          </ScrollView>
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
    maxWidth: 400,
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
    marginBottom: 14,
  },
  title: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  list: {
    maxHeight: 460,
  },
  item: {
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0,0,0,0.08)',
  },
  question: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: COLORS.textPrimary,
    marginBottom: 4,
  },
  answer: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    lineHeight: 19,
    color: 'rgba(0,0,0,0.6)',
  },
});
