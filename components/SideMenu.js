import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
  interpolate,
  Extrapolation,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import Avatar from './Avatar';
import AuthModal from './AuthModal';
import ConfirmDialog from './ConfirmDialog';
import { COLORS, FONTS } from '../constants/theme';
import { MENU_ITEMS } from '../constants/menu';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';

const ROW_HEIGHT = 56;
const ROW_GAP = 10;
const SLOT = ROW_HEIGHT + ROW_GAP;
const RAIL_WIDTH = 30;
const BALL_SIZE = 16;
const JUMP_HEIGHT = 22;
const SPRING_CONFIG = { damping: 34, stiffness: 210, mass: 0.9 };
// The jump arc totals 160+130+110ms below. A spring's "finished" flag only
// flips once its tiny trailing oscillations decay below a threshold, which
// visually looks done well before that — so the ball's own move to its slot
// uses a fixed-duration timing instead, matched to the arc, so closing the
// menu doesn't lag behind what the eye already sees as "arrived".
const BALL_MOVE_MS = 400;

function MenuRow({ item, index, activeIndex, onPress }) {
  const { t, fonts } = useLanguage();
  const rowStyle = useAnimatedStyle(() => {
    const scale = interpolate(
      activeIndex.value,
      [index - 1, index, index + 1],
      [1, 1.06, 1],
      Extrapolation.CLAMP
    );
    return { transform: [{ scale }] };
  });

  const glowStyle = useAnimatedStyle(() => {
    const opacity = interpolate(
      activeIndex.value,
      [index - 0.6, index, index + 0.6],
      [0, 1, 0],
      Extrapolation.CLAMP
    );
    return { opacity };
  });

  return (
    <Pressable onPress={onPress} style={styles.row}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.rowGlow, glowStyle]}>
        <LinearGradient
          colors={COLORS.rowGlow}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <Animated.View style={[styles.rowInner, rowStyle]}>
        <Ionicons name={item.icon} size={20} color={COLORS.textPrimary} />
        <Text style={[styles.rowLabel, { fontFamily: fonts.semiBold }]}>{t(`nav.${item.key}`)}</Text>
      </Animated.View>
    </Pressable>
  );
}

export default function SideMenu({ visible, onClose, onNavigate }) {
  const { width } = useWindowDimensions();
  const panelWidth = Math.min(300, width * 0.8);
  const { user, profile, signOut } = useAuth();
  const { t, fonts } = useLanguage();
  const [authOpen, setAuthOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  const progress = useSharedValue(0);
  const activeIndex = useSharedValue(0);
  const ballY = useSharedValue(0);
  const ballArc = useSharedValue(0);

  useEffect(() => {
    progress.value = withTiming(visible ? 1 : 0, { duration: 320 });
  }, [visible]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: progress.value * 0.55,
  }));

  const panelStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: interpolate(progress.value, [0, 1], [panelWidth, 0]) },
    ],
  }));

  const ballStyle = useAnimatedStyle(() => {
    const squash = interpolate(
      ballArc.value,
      [-JUMP_HEIGHT, 0],
      [1.3, 1],
      Extrapolation.CLAMP
    );
    return {
      transform: [
        { translateY: ballY.value + ballArc.value },
        { scaleX: 2 - squash },
        { scaleY: squash },
      ],
    };
  });

  const finishSelection = (index) => {
    onNavigate?.(MENU_ITEMS[index].key);
  };

  const selectItem = (index) => {
    activeIndex.value = withSpring(index, SPRING_CONFIG);
    // Navigation (and the page's white-fade transition) only starts once the
    // ball actually lands on its slot, not the moment it's tapped.
    ballY.value = withTiming(index * SLOT, { duration: BALL_MOVE_MS, easing: Easing.out(Easing.cubic) }, (finished) => {
      if (finished) {
        runOnJS(onClose)();
        runOnJS(finishSelection)(index);
      }
    });
    ballArc.value = withSequence(
      withTiming(-JUMP_HEIGHT, { duration: 160, easing: Easing.out(Easing.quad) }),
      withTiming(2, { duration: 130, easing: Easing.in(Easing.quad) }),
      withTiming(0, { duration: 110, easing: Easing.out(Easing.quad) })
    );
  };

  const maxIndex = MENU_ITEMS.length - 1;
  const dragStartY = useSharedValue(0);

  const panGesture = Gesture.Pan()
    .onStart(() => {
      dragStartY.value = ballY.value;
    })
    .onUpdate((e) => {
      const next = Math.max(0, Math.min(maxIndex * SLOT, dragStartY.value + e.translationY));
      ballY.value = next;
      activeIndex.value = next / SLOT;
    })
    .onEnd(() => {
      const nearest = Math.max(0, Math.min(maxIndex, Math.round(ballY.value / SLOT)));
      ballY.value = withTiming(nearest * SLOT, { duration: BALL_MOVE_MS, easing: Easing.out(Easing.cubic) }, (finished) => {
        if (finished) {
          runOnJS(onClose)();
          runOnJS(finishSelection)(nearest);
        }
      });
      activeIndex.value = withSpring(nearest, SPRING_CONFIG);
    });

  return (
    <View style={styles.root} pointerEvents={visible ? 'auto' : 'none'}>
      <Animated.View style={[styles.backdrop, backdropStyle]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
      </Animated.View>

      <Animated.View style={[styles.panelWrap, { width: panelWidth }, panelStyle]}>
        <GlassSurface
          radius={24}
          intensity={100}
          overlayOpacity={0.55}
          style={[styles.panel, styles.panelCorners]}
          contentStyle={styles.panelContent}
        >
          <View style={styles.header}>
            <Text style={[styles.headerTitle, { fontFamily: fonts.bold }]}>{t('sideMenu.menuTitle')}</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={22} color={COLORS.textPrimary} />
            </Pressable>
          </View>

          <ScrollView style={styles.listScroll} showsVerticalScrollIndicator={false}>
            <View style={styles.listWrap}>
              <View style={styles.rail}>
                <GestureDetector gesture={panGesture}>
                  <Animated.View style={[styles.ball, ballStyle]} hitSlop={12}>
                    <LinearGradient
                      colors={COLORS.indicator}
                      start={{ x: 0.2, y: 0.2 }}
                      end={{ x: 0.8, y: 0.8 }}
                      style={styles.ballFill}
                    />
                  </Animated.View>
                </GestureDetector>
              </View>

              <View style={styles.rowsColumn}>
                {MENU_ITEMS.map((item, index) => (
                  <MenuRow
                    key={item.key}
                    item={item}
                    index={index}
                    activeIndex={activeIndex}
                    onPress={() => selectItem(index)}
                  />
                ))}
              </View>
            </View>
          </ScrollView>

          <View style={styles.footer}>
            <View style={styles.divider} />
            {user ? (
              <>
                <View style={styles.signedInRow}>
                  <Avatar pfpNumber={profile?.pfp_number} pfpUrl={profile?.pfp_url} size={32} />
                  <Text style={[styles.signedInAs, { fontFamily: fonts.medium }]} numberOfLines={1}>
                    {t('sideMenu.signedInAs', { email: user.email })}
                  </Text>
                </View>
                <Pressable
                  style={styles.accountButton}
                  onPress={() => {
                    onClose();
                    onNavigate?.('account');
                  }}
                >
                  <Ionicons name="person-circle-outline" size={18} color={COLORS.textPrimary} />
                  <Text style={[styles.accountButtonText, { fontFamily: fonts.semiBold }]}>{t('sideMenu.account')}</Text>
                </Pressable>
                <Pressable style={styles.authButton} onPress={() => setLogoutConfirmOpen(true)}>
                  <LinearGradient
                    colors={COLORS.indicator}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.authButtonFill}
                  >
                    <Text style={[styles.authButtonText, { fontFamily: fonts.bold }]}>{t('sideMenu.logout')}</Text>
                  </LinearGradient>
                </Pressable>
              </>
            ) : (
              <Pressable style={styles.authButton} onPress={() => setAuthOpen(true)}>
                <LinearGradient
                  colors={COLORS.indicator}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.authButtonFill}
                >
                  <Text style={[styles.authButtonText, { fontFamily: fonts.bold }]}>{t('sideMenu.loginSignup')}</Text>
                </LinearGradient>
              </Pressable>
            )}
          </View>
        </GlassSurface>
      </Animated.View>

      <AuthModal visible={authOpen} onClose={() => setAuthOpen(false)} />

      <ConfirmDialog
        visible={logoutConfirmOpen}
        title={t('sideMenu.logoutConfirmTitle')}
        message={t('sideMenu.logoutConfirmMessage')}
        confirmLabel={t('sideMenu.yes')}
        cancelLabel={t('sideMenu.no')}
        onCancel={() => setLogoutConfirmOpen(false)}
        onConfirm={() => {
          setLogoutConfirmOpen(false);
          signOut();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // On Android, a plain position:absolute sibling isn't reliably stacked
  // above other content by JSX order alone — it needs an explicit zIndex
  // *and* elevation (same reasoning as StreakCelebration/GiftOverlay's
  // overlays). Without this the menu could render behind page content
  // (e.g. BottomBar's own elevation, or a GlassSurface's blur layer) and
  // swallow taps meant for it instead of reaching its rows.
  root: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 998,
    elevation: 998,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#000000',
  },
  panelWrap: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
  },
  panel: {
    flex: 1,
  },
  panelCorners: {
    borderTopRightRadius: 0,
    borderBottomRightRadius: 0,
  },
  panelContent: {
    flex: 1,
    paddingTop: 60,
    paddingHorizontal: 18,
    paddingBottom: 24,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  headerTitle: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  listScroll: {
    flex: 1,
  },
  listWrap: {
    flexDirection: 'row',
  },
  rail: {
    width: RAIL_WIDTH,
    position: 'relative',
  },
  ball: {
    position: 'absolute',
    top: (ROW_HEIGHT - BALL_SIZE) / 2,
    left: (RAIL_WIDTH - BALL_SIZE) / 2,
    width: BALL_SIZE,
    height: BALL_SIZE,
    borderRadius: BALL_SIZE / 2,
    overflow: 'hidden',
    shadowColor: '#d4af37',
    shadowOpacity: 0.7,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 6,
  },
  ballFill: {
    flex: 1,
  },
  rowsColumn: {
    flex: 1,
  },
  row: {
    height: ROW_HEIGHT,
    marginBottom: ROW_GAP,
    justifyContent: 'center',
  },
  rowGlow: {
    borderRadius: 16,
    overflow: 'hidden',
  },
  rowInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 12,
  },
  rowLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  footer: {
    gap: 16,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.glassBorder,
  },
  signedInRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  signedInAs: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: COLORS.textPrimary,
  },
  accountButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 16,
    paddingVertical: 12,
    borderWidth: 1.5,
    borderColor: COLORS.glassBorder,
  },
  accountButtonText: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  authButton: {
    borderRadius: 16,
    overflow: 'hidden',
  },
  authButtonFill: {
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  authButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#1c1408',
  },
});
