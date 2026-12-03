import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import FadingCoverImage from './FadingCoverImage';
import { COLORS, FONTS } from '../constants/theme';

const TILE_SIZE = 110;

// Purely presentational — a title, a horizontal scroll of cover tiles, and
// a "See All" link. All the actual logic (buy/read/watch/edit) lives in
// the caller (BooksPage or VideosPage); tapping a tile here just reports
// which item was tapped. `cacheCategory` picks the right FadingCoverImage
// disk-cache bucket ('book-covers' | 'video-covers').
export default function MediaCategoryRow({ title, items, cacheCategory, onPressItem, onSeeAll }) {
  if (items.length === 0) return null;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>{title}</Text>
        <Pressable style={styles.seeAll} onPress={onSeeAll} hitSlop={8}>
          <Text style={styles.seeAllText}>See All</Text>
          <Ionicons name="chevron-forward" size={14} color={COLORS.textAccent} />
        </Pressable>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {items.map((item) => (
          <Pressable key={item.id} style={styles.tileWrap} onPress={() => onPressItem(item)}>
            <GlassSurface radius={14} intensity={45} contentStyle={styles.tileContent} style={styles.tile}>
              <FadingCoverImage
                uri={item.coverUrl}
                cacheCategory={cacheCategory}
                cacheId={item.id}
                style={styles.cover}
                imageStyle={styles.coverImage}
              />
            </GlassSurface>
            <Text style={styles.itemTitle} numberOfLines={2}>
              {item.title}
            </Text>
            <Text style={styles.itemPrice}>{item.isFree ? 'Free' : `₹${item.price}`}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.textOnDark,
  },
  seeAll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  seeAllText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: COLORS.textAccent,
  },
  row: {
    gap: 10,
  },
  tileWrap: {
    width: TILE_SIZE,
  },
  tile: {
    width: TILE_SIZE,
    height: TILE_SIZE,
    marginBottom: 6,
  },
  tileContent: {
    flex: 1,
    padding: 0,
  },
  cover: {
    flex: 1,
    borderRadius: 14,
  },
  coverImage: {
    borderRadius: 14,
  },
  itemTitle: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: COLORS.textOnDark,
  },
  itemPrice: {
    marginTop: 2,
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: COLORS.textAccent,
  },
});
