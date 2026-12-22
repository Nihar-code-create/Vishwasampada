import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, {
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  Extrapolation,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import FadingCoverImage from './FadingCoverImage';
import { COLORS, DISPLAY_FONT, FONTS } from '../constants/theme';

const CARD_W = 128;
const CARD_H = 166;
const GAP = 18;
const ITEM_W = CARD_W + GAP;

// Not a dialog box: there is no panel and no card. The page behind is
// covered by a solid dark wash (used to also blur it via BlurView, but
// that rendered unreliably on Android in a production build — see
// GlassSurface.js) and the bundle's own content stands directly on top of
// it, so the book covers are the only things on screen with edges.
function RingCard({ book, index, scrollX, onPress }) {
  const center = index * ITEM_W;
  const inputRange = [center - ITEM_W, center, center + ITEM_W];

  const style = useAnimatedStyle(() => {
    const scale = interpolate(scrollX.value, inputRange, [0.72, 1, 0.72], Extrapolation.CLAMP);
    const opacity = interpolate(scrollX.value, inputRange, [0.35, 1, 0.35], Extrapolation.CLAMP);
    return { transform: [{ scale }], opacity };
  });

  return (
    <Animated.View style={[styles.ringCard, style, { marginRight: GAP }]}>
      <Pressable onPress={() => onPress(book)} style={StyleSheet.absoluteFill}>
        {book.coverUrl ? (
          <FadingCoverImage uri={book.coverUrl} style={styles.ringCardImage} imageStyle={styles.ringCardImageInner} />
        ) : (
          <View style={[styles.ringCardImage, styles.ringCardBlank]}>
            <Text style={styles.ringCardBlankText}>{book.title}</Text>
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

export default function BundleDetailDialog({ bundle, busy, error, onClose, onOpenBook, onBuy, onBuyDownload }) {
  const { width: windowWidth } = useWindowDimensions();
  const [focused, setFocused] = useState(0);
  const scrollX = useSharedValue(0);

  const onScroll = useAnimatedScrollHandler((event) => {
    scrollX.value = event.contentOffset.x;
  });

  if (!bundle) return null;

  const books = bundle.books;
  const current = books[Math.min(focused, books.length - 1)];
  const saving =
    !bundle.freeForMod && bundle.originalPrice != null ? Math.round(bundle.originalPrice - bundle.price) : null;
  const sidePad = Math.max((windowWidth - CARD_W) / 2 - 40, GAP);

  const handleMomentumEnd = (event) => {
    const index = Math.round(event.nativeEvent.contentOffset.x / ITEM_W);
    setFocused(Math.max(0, Math.min(index, books.length - 1)));
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose}>
        <View style={[StyleSheet.absoluteFill, styles.wash]} />
      </Pressable>

      <View style={styles.centerWrap} pointerEvents="box-none">
        <View style={styles.content} pointerEvents="box-none">
          <Pressable style={styles.closeButton} onPress={onClose} hitSlop={10}>
            <Ionicons name="close" size={18} color={COLORS.grey300} />
          </Pressable>

          <Text style={styles.title} numberOfLines={3}>
            {bundle.title}
          </Text>
          {!!bundle.description && (
            <Text style={styles.description} numberOfLines={4}>
              {bundle.description}
            </Text>
          )}

          <View style={styles.pricesRow}>
            {!bundle.freeForMod && bundle.originalPrice != null && (
              <Text style={styles.was}>₹{bundle.originalPrice}</Text>
            )}
            <Text style={styles.now}>{bundle.freeForMod ? 'Free' : `₹${bundle.price}`}</Text>
            {saving > 0 && (
              <View style={styles.saveBadge}>
                <Text style={styles.saveBadgeText}>Save ₹{saving}</Text>
              </View>
            )}
          </View>
          <Text style={styles.count}>
            {bundle.bookCount} {bundle.bookCount === 1 ? 'book' : 'books'} in this bundle
          </Text>

          <Animated.ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            snapToInterval={ITEM_W}
            decelerationRate="fast"
            disableIntervalMomentum
            contentContainerStyle={{ paddingHorizontal: sidePad }}
            onScroll={onScroll}
            onMomentumScrollEnd={handleMomentumEnd}
            scrollEventThrottle={16}
            style={styles.ring}
          >
            {books.map((book, index) => (
              <RingCard key={book.id} book={book} index={index} scrollX={scrollX} onPress={(b) => onOpenBook(b.id)} />
            ))}
          </Animated.ScrollView>

          <View style={styles.focusedWrap}>
            <Text style={styles.focused} numberOfLines={1}>
              {current ? current.title : ''}
            </Text>
            <Text style={styles.hint}>Tap a cover to open it</Text>
          </View>

          {!!error && <Text style={styles.error}>{error}</Text>}

          <View style={styles.actions}>
            {bundle.hasAccess ? (
              <Text style={styles.owned}>
                {bundle.freeForMod ? 'Included in your account' : 'You own this bundle'}
              </Text>
            ) : (
              <Pressable style={styles.buyButton} onPress={() => onBuy(bundle)} disabled={busy}>
                {busy ? (
                  <ActivityIndicator size="small" color={COLORS.accentOn} />
                ) : (
                  <Text style={styles.buyButtonText}>Buy bundle — ₹{bundle.price}</Text>
                )}
              </Pressable>
            )}
            {bundle.downloadPrice != null && !bundle.hasDownloadAccess && (
              <Pressable style={styles.downloadButton} onPress={() => onBuyDownload(bundle)} disabled={busy}>
                {busy ? (
                  <ActivityIndicator size="small" color={COLORS.grey100} />
                ) : (
                  <Text style={styles.downloadButtonText}>Download all — ₹{bundle.downloadPrice}</Text>
                )}
              </Pressable>
            )}
            {bundle.hasDownloadAccess && <Text style={styles.owned}>Downloads unlocked</Text>}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wash: {
    backgroundColor: COLORS.viewWash,
  },
  centerWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 36,
  },
  content: {
    width: '100%',
    maxWidth: 440,
    maxHeight: '100%',
    alignItems: 'center',
  },
  closeButton: {
    alignSelf: 'flex-end',
    marginBottom: -6,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.glassTop,
    borderWidth: 1,
    borderColor: COLORS.glassBorder2,
  },
  title: {
    fontFamily: DISPLAY_FONT.regular,
    fontSize: 30,
    lineHeight: 34,
    color: COLORS.grey100,
    textAlign: 'center',
    marginTop: 8,
  },
  description: {
    marginTop: 8,
    fontFamily: FONTS.regular,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.grey300,
    textAlign: 'center',
  },
  pricesRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
    marginTop: 10,
  },
  was: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.grey500,
    textDecorationLine: 'line-through',
  },
  now: {
    fontFamily: FONTS.extraBold,
    fontSize: 22,
    color: COLORS.grey100,
  },
  saveBadge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: COLORS.accentSoft,
  },
  saveBadgeText: {
    fontFamily: FONTS.bold,
    fontSize: 11,
    color: COLORS.grey100,
  },
  count: {
    marginTop: 2,
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: COLORS.grey500,
  },
  ring: {
    marginTop: 20,
    height: CARD_H,
    width: '100%',
  },
  ringCard: {
    width: CARD_W,
    height: CARD_H,
    borderRadius: 14,
    overflow: 'hidden',
  },
  ringCardImage: {
    width: '100%',
    height: '100%',
  },
  ringCardImageInner: {
    borderRadius: 14,
  },
  ringCardBlank: {
    backgroundColor: COLORS.bgElevated2,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
  },
  ringCardBlankText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: COLORS.grey300,
    textAlign: 'center',
  },
  focusedWrap: {
    marginTop: 14,
    alignItems: 'center',
    gap: 3,
  },
  focused: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.grey100,
    textAlign: 'center',
  },
  hint: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: COLORS.grey500,
  },
  error: {
    marginTop: 10,
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: COLORS.grey100,
    textAlign: 'center',
  },
  actions: {
    width: '100%',
    marginTop: 20,
    gap: 10,
    alignItems: 'center',
  },
  buyButton: {
    width: '100%',
    height: 48,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.accent,
  },
  buyButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.accentOn,
  },
  downloadButton: {
    width: '100%',
    height: 46,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.glassBorder2,
    backgroundColor: COLORS.glassTop,
    alignItems: 'center',
    justifyContent: 'center',
  },
  downloadButtonText: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: COLORS.grey100,
  },
  owned: {
    textAlign: 'center',
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: COLORS.grey100,
  },
});
