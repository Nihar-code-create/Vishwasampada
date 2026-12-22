import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import GlassSurface from './GlassSurface';
import FadingCoverImage from './FadingCoverImage';
import BundleDetailDialog from './BundleDetailDialog';
import AuthModal from './AuthModal';
import { COLORS, FONTS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';
import { runPlayPurchase } from '../lib/playBilling';
import {
  createBundleDownloadPlayOrder,
  createBundlePlayOrder,
  fetchBundles,
  fetchPublicBundles,
  verifyBundleDownloadPlayPurchase,
  verifyBundlePlayPurchase,
} from '../lib/bundles';

const CARD_W = 52;
const CARD_H = 68;
// Resting angles, website-equivalent (-20/0/20 for three, -13/13 for two,
// 0 for one) — always laid out as three slots so a two-book bundle still
// reads as a fan rather than a lone cover sitting crooked.
function anglesFor(count) {
  if (count <= 1) return [0];
  if (count === 2) return [-13, 13];
  return [-20, 0, 20];
}

// One cover in the fan. Pivots from its own bottom-centre: RN has no CSS
// transform-origin, so the pivot is faked by translating down by half the
// card's height, rotating, then translating back — rotation happens around
// the shifted origin, same trick used for clock hands.
function FanCard({ uri, title, angle, spread, index, total }) {
  const angleValue = useSharedValue(angle);

  useEffect(() => {
    angleValue.value = withSpring(spread ? angle * 1.4 : angle, { damping: 14, stiffness: 180 });
  }, [spread, angle, angleValue]);

  const style = useAnimatedStyle(() => ({
    transform: [
      { translateY: CARD_H / 2 },
      { rotate: `${angleValue.value}deg` },
      { translateY: -CARD_H / 2 },
      { translateY: spread ? -3 : 0 },
    ],
  }));

  return (
    <Animated.View
      style={[
        styles.fanCard,
        style,
        { zIndex: index === 1 ? 3 : 2 - Math.abs(index - 1) },
      ]}
    >
      {uri ? (
        <FadingCoverImage uri={uri} style={styles.fanCardImage} imageStyle={styles.fanCardImageInner} />
      ) : (
        <View style={[styles.fanCardImage, styles.fanCardBlank]}>
          <Text style={styles.fanCardBlankText}>{title?.[0]}</Text>
        </View>
      )}
    </Animated.View>
  );
}

function BundleCard({ bundle, onOpen }) {
  const [pressed, setPressed] = useState(false);
  const covers = bundle.coverUrls.slice(0, 3);
  const angles = anglesFor(covers.length);

  return (
    <Pressable
      onPress={() => onOpen(bundle)}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
    >
      <GlassSurface radius={22} style={styles.card} contentStyle={styles.cardContent}>
        <View style={styles.stage}>
          {covers.map((url, i) => (
            <FanCard
              key={url ?? i}
              uri={url}
              title={bundle.title}
              angle={angles[i]}
              spread={pressed}
              index={i}
              total={covers.length}
            />
          ))}
        </View>

        <View style={styles.info}>
          <Text style={styles.title} numberOfLines={2}>
            {bundle.title}
          </Text>
          <View style={styles.pricesRow}>
            {!bundle.freeForMod && bundle.originalPrice != null && (
              <Text style={styles.was}>₹{bundle.originalPrice}</Text>
            )}
            <Text style={styles.now}>{bundle.freeForMod ? 'Free' : `₹${bundle.price}`}</Text>
          </View>
          <Text style={styles.count}>
            {bundle.bookCount} {bundle.bookCount === 1 ? 'book' : 'books'}
          </Text>
          {bundle.hasAccess && !bundle.freeForMod && (
            <View style={styles.ownedBadge}>
              <Text style={styles.ownedBadgeText}>Owned</Text>
            </View>
          )}
        </View>
      </GlassSurface>
    </Pressable>
  );
}

// Self-contained: fetches its own bundles, owns the detail dialog and the
// whole buy/download-all Play Billing flow, and only reports up which book
// to open when a cover inside the dialog is tapped — BooksPage mounts this
// once and otherwise doesn't need to know bundles exist.
export default function BundleShelf({ onOpenBook }) {
  const { user } = useAuth();
  const [bundles, setBundles] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [busyKind, setBusyKind] = useState(null); // null | 'purchase' | 'download'
  const [error, setError] = useState('');
  const [authOpen, setAuthOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (user ? fetchBundles() : fetchPublicBundles()).then(({ bundles: list }) => {
      if (!cancelled) setBundles(list);
    });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const selected = bundles.find((b) => b.id === selectedId) ?? null;

  const handleBuy = async (bundle) => {
    if (!user) {
      setAuthOpen(true);
      return;
    }
    setError('');
    setBusyKind('purchase');
    const { cancelled, error: purchaseError } = await runPlayPurchase({
      startOrder: () => createBundlePlayOrder(bundle.id),
      verify: (payload) => verifyBundlePlayPurchase(bundle.id, payload),
    });
    setBusyKind(null);
    if (cancelled) return;
    if (purchaseError) {
      setError(purchaseError.message || 'Could not complete the payment.');
      return;
    }
    setBundles((prev) => prev.map((b) => (b.id === bundle.id ? { ...b, hasAccess: true } : b)));
  };

  const handleBuyDownload = async (bundle) => {
    if (!user) {
      setAuthOpen(true);
      return;
    }
    setError('');
    setBusyKind('download');
    const { cancelled, error: purchaseError } = await runPlayPurchase({
      startOrder: () => createBundleDownloadPlayOrder(bundle.id),
      verify: (payload) => verifyBundleDownloadPlayPurchase(bundle.id, payload),
    });
    setBusyKind(null);
    if (cancelled) return;
    if (purchaseError) {
      setError(purchaseError.message || 'Could not complete the payment.');
      return;
    }
    setBundles((prev) => prev.map((b) => (b.id === bundle.id ? { ...b, hasDownloadAccess: true } : b)));
  };

  if (!bundles || bundles.length === 0) return null;

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>Bundle Offers</Text>
      <View style={styles.list}>
        {bundles.map((bundle) => (
          <BundleCard key={bundle.id} bundle={bundle} onOpen={() => setSelectedId(bundle.id)} />
        ))}
      </View>

      <BundleDetailDialog
        bundle={selected}
        busy={!!busyKind}
        error={error}
        onClose={() => {
          setSelectedId(null);
          setError('');
        }}
        onOpenBook={(bookId) => {
          setSelectedId(null);
          onOpenBook(bookId);
        }}
        onBuy={handleBuy}
        onBuyDownload={handleBuyDownload}
      />

      <AuthModal visible={authOpen} onClose={() => setAuthOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 10,
    marginBottom: 18,
  },
  heading: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.textOnDark,
  },
  list: {
    gap: 12,
  },
  card: {
    width: '100%',
  },
  cardContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
  },
  stage: {
    width: 110,
    height: 86,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  fanCard: {
    position: 'absolute',
    bottom: 4,
    width: CARD_W,
    height: CARD_H,
    borderRadius: 7,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  fanCardImage: {
    width: '100%',
    height: '100%',
  },
  fanCardImageInner: {
    borderRadius: 7,
  },
  fanCardBlank: {
    backgroundColor: COLORS.bgElevated2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fanCardBlankText: {
    fontFamily: FONTS.extraBold,
    fontSize: 18,
    color: COLORS.grey500,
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
  pricesRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  was: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: COLORS.grey500,
    textDecorationLine: 'line-through',
  },
  now: {
    fontFamily: FONTS.extraBold,
    fontSize: 16,
    color: COLORS.grey100,
  },
  count: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: COLORS.grey500,
  },
  ownedBadge: {
    alignSelf: 'flex-start',
    marginTop: 2,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accentDim,
  },
  ownedBadgeText: {
    fontFamily: FONTS.bold,
    fontSize: 10,
    letterSpacing: 0.3,
    textTransform: 'uppercase',
    color: COLORS.grey100,
  },
});
