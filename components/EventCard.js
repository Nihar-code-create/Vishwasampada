import { Pressable, StyleSheet, Text, View } from 'react-native';
import GlassSurface from './GlassSurface';
import FadingCoverImage from './FadingCoverImage';
import { COLORS, FONTS } from '../constants/theme';

// The events-list row: 1:1 cover on the left, title + description on the
// right — same cardContent recipe as BundleShelf's BundleCard, swapping
// its 3-cover fan stage for a single square cover.
export default function EventCard({ event, onOpen }) {
  return (
    <Pressable onPress={() => onOpen(event)}>
      <GlassSurface radius={22} style={styles.card} contentStyle={styles.cardContent}>
        <FadingCoverImage uri={event.coverUrl} style={styles.cover} imageStyle={styles.coverImage} />
        <View style={styles.info}>
          <Text style={styles.title} numberOfLines={2}>
            {event.title}
          </Text>
          {!!event.description && (
            <Text style={styles.description} numberOfLines={2}>
              {event.description}
            </Text>
          )}
          {event.isClosed ? (
            <Text style={styles.status}>Closed</Text>
          ) : event.hasSubmitted ? (
            <Text style={styles.status}>Submitted</Text>
          ) : null}
        </View>
      </GlassSurface>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
  },
  cardContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
  },
  cover: {
    width: 72,
    height: 72,
    borderRadius: 14,
    backgroundColor: COLORS.bgElevated2,
  },
  coverImage: {
    borderRadius: 14,
  },
  info: {
    flex: 1,
    gap: 3,
  },
  title: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.textOnDark,
  },
  description: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: COLORS.grey300,
  },
  status: {
    marginTop: 2,
    fontFamily: FONTS.bold,
    fontSize: 10,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    color: COLORS.grey500,
  },
});
