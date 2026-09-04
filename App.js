import { useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { Image, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, RadialGradient, Stop, Circle } from 'react-native-svg';
import {
  useFonts,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
} from '@expo-google-fonts/inter';
import FluidBackground from './components/FluidBackground';
import FeatureBanner from './components/FeatureBanner';
import QuoteOfDay from './components/QuoteOfDay';
import StreakCard from './components/StreakCard';
import StreakCelebration from './components/StreakCelebration';
import ServiceGrid from './components/ServiceGrid';
import HamburgerButton from './components/HamburgerButton';
import NotificationsPage from './components/NotificationsPage';
import SideMenu from './components/SideMenu';
import BottomBar from './components/BottomBar';
import BlankPage from './components/BlankPage';
import GamesPage from './components/GamesPage';
import MorePage from './components/MorePage';
import AccountPage from './components/AccountPage';
import VideosPage from './components/VideosPage';
import SudokuScreen from './components/SudokuScreen';
import MatchstickScreen from './components/MatchstickScreen';
import VedicMathsScreen from './components/VedicMathsScreen';
import MemoryCardsScreen from './components/MemoryCardsScreen';
import WordScrambleScreen from './components/WordScrambleScreen';
import { AuthProvider } from './contexts/AuthContext';
import { StreakProvider } from './contexts/StreakContext';
import { NotificationsProvider } from './contexts/NotificationsContext';
import { COLORS, FONTS } from './constants/theme';
import { PAGE_LABELS } from './constants/menu';

const CONTENT_MAX_WIDTH = 640;
const CONTENT_HORIZONTAL_PADDING = 48;
const LOGO_GLOW_SIZE = 150;
const logo = require('./assets/vishwasampada-logo.png');

export default function App() {
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, CONTENT_MAX_WIDTH) - CONTENT_HORIZONTAL_PADDING;
  const brandAvailableWidth = Math.max(contentWidth - 46, 80);
  const brandFontSize = Math.max(12, Math.min(20, brandAvailableWidth / 11));

  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
  });

  const [menuOpen, setMenuOpen] = useState(false);
  const [activePage, setActivePage] = useState('home');
  const [sudokuOpen, setSudokuOpen] = useState(false);
  const [matchsticksOpen, setMatchsticksOpen] = useState(false);
  const [vedicMathsOpen, setVedicMathsOpen] = useState(false);
  const [memoryCardsOpen, setMemoryCardsOpen] = useState(false);
  const [wordScrambleOpen, setWordScrambleOpen] = useState(false);

  const openGame = (key) => {
    if (key === 'sudoku') setSudokuOpen(true);
    if (key === 'matchsticks') setMatchsticksOpen(true);
    if (key === 'vedicmaths') setVedicMathsOpen(true);
    if (key === 'memorycards') setMemoryCardsOpen(true);
    if (key === 'wordscramble') setWordScrambleOpen(true);
  };

  const whiteFade = useSharedValue(0);
  const whiteFadeStyle = useAnimatedStyle(() => ({ opacity: whiteFade.value }));

  const navigateTo = (key) => {
    if (!key || key === activePage) return;
    whiteFade.value = withTiming(1, { duration: 200, easing: Easing.inOut(Easing.quad) }, (finished) => {
      if (finished) runOnJS(setActivePage)(key);
    });
  };

  // Only start fading the white cover away once React has actually
  // committed and painted the new page underneath it — a fixed-duration
  // hold was too short on slower devices, revealing the swap mid-render.
  useEffect(() => {
    whiteFade.value = withTiming(0, { duration: 260, easing: Easing.inOut(Easing.quad) });
  }, [activePage]);

  if (!fontsLoaded) {
    return <View style={styles.root} />;
  }

  return (
    <GestureHandlerRootView style={styles.gestureRoot}>
      <AuthProvider>
        <StreakProvider>
          <NotificationsProvider>
            <SafeAreaProvider>
              <View style={styles.root}>
                <FluidBackground />

                <SafeAreaView style={styles.safe}>
                  <ScrollView
                    contentContainerStyle={styles.scrollContent}
                    showsVerticalScrollIndicator={false}
                  >
                    <View style={styles.content}>
                      <View style={styles.brandRow}>
                        <Image
                          source={logo}
                          style={[styles.logo, { width: brandFontSize * 1.4, height: brandFontSize * 1.4 }]}
                        />
                        <Text
                          style={[styles.brand, { fontSize: brandFontSize }]}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.5}
                        >
                          VISHWASAMPADA
                        </Text>
                      </View>

                      <View style={styles.pageArea}>
                        {activePage === 'home' ? (
                          <>
                            <StreakCard />

                            <FeatureBanner />

                            <QuoteOfDay />

                            <Text style={styles.sectionTitle}>Our Services</Text>

                            <ServiceGrid />
                          </>
                        ) : activePage === 'games' ? (
                          <BlankPage title="Games">
                            <GamesPage onOpenGame={openGame} />
                          </BlankPage>
                        ) : activePage === 'notifications' ? (
                          <BlankPage title="Notifications">
                            <NotificationsPage />
                          </BlankPage>
                        ) : activePage === 'account' ? (
                          <BlankPage title="Account">
                            <AccountPage />
                          </BlankPage>
                        ) : activePage === 'videos' ? (
                          <BlankPage title="Exclusive Videos">
                            <VideosPage />
                          </BlankPage>
                        ) : activePage === 'more' ? (
                          <BlankPage title="More">
                            <MorePage />
                          </BlankPage>
                        ) : (
                          <BlankPage title={PAGE_LABELS[activePage]} />
                        )}
                      </View>
                    </View>
                  </ScrollView>

                  {/* Floats over the scrollable content instead of reserving
                      its own full-width row, so content can scroll all the
                      way up underneath it rather than stopping at a hard
                      edge below a static header bar. */}
                  <View style={styles.headerOverlay} pointerEvents="box-none">
                    <HamburgerButton onPress={() => setMenuOpen(true)} />
                  </View>
                </SafeAreaView>

                <SudokuScreen visible={sudokuOpen} onClose={() => setSudokuOpen(false)} />

                <MatchstickScreen visible={matchsticksOpen} onClose={() => setMatchsticksOpen(false)} />

                <VedicMathsScreen visible={vedicMathsOpen} onClose={() => setVedicMathsOpen(false)} />

                <MemoryCardsScreen visible={memoryCardsOpen} onClose={() => setMemoryCardsOpen(false)} />

                <WordScrambleScreen visible={wordScrambleOpen} onClose={() => setWordScrambleOpen(false)} />

                <BottomBar activePage={activePage} onNavigate={navigateTo} />

                {/* Rendered after BottomBar so the side menu panel layers on
                    top of it when open. */}
                <SideMenu
                  visible={menuOpen}
                  onClose={() => setMenuOpen(false)}
                  onNavigate={navigateTo}
                />

                <StreakCelebration />

                {/* Rendered last so it overlaps everything, including the side
                    menu panel, while a page transition is in flight. */}
                <Animated.View style={[styles.whiteFade, whiteFadeStyle]} pointerEvents="none">
                  <View style={styles.whiteFadeLogoWrap}>
                    <Svg width={LOGO_GLOW_SIZE} height={LOGO_GLOW_SIZE} style={styles.whiteFadeGlow}>
                      <Defs>
                        <RadialGradient id="transitionGlow" cx="50%" cy="50%" r="50%">
                          <Stop offset="0%" stopColor="#f3d98b" stopOpacity={0.55} />
                          <Stop offset="45%" stopColor="#d4af37" stopOpacity={0.25} />
                          <Stop offset="100%" stopColor="#d4af37" stopOpacity={0} />
                        </RadialGradient>
                      </Defs>
                      <Circle
                        cx={LOGO_GLOW_SIZE / 2}
                        cy={LOGO_GLOW_SIZE / 2}
                        r={LOGO_GLOW_SIZE / 2}
                        fill="url(#transitionGlow)"
                      />
                    </Svg>
                    <Image source={logo} style={styles.whiteFadeLogo} resizeMode="contain" />
                  </View>
                  <Text style={styles.whiteFadeBrand}>VISHWASAMPADA</Text>
                  <Text style={styles.whiteFadeQuote}>&ldquo;our desire is your smile&rdquo;</Text>
                </Animated.View>

                <StatusBar style="light" translucent backgroundColor="transparent" />
              </View>
            </SafeAreaProvider>
          </NotificationsProvider>
        </StreakProvider>
      </AuthProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  gestureRoot: {
    flex: 1,
  },
  root: {
    flex: 1,
    backgroundColor: '#000000',
    overflow: 'hidden',
  },
  safe: {
    flex: 1,
  },
  headerOverlay: {
    position: 'absolute',
    top: 8,
    right: 24,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 64,
    paddingBottom: 140,
  },
  content: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    gap: 22,
  },
  pageArea: {
    gap: 22,
  },
  whiteFade: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  whiteFadeLogoWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  whiteFadeGlow: {
    position: 'absolute',
    top: -(LOGO_GLOW_SIZE - 64) / 2,
    left: -(LOGO_GLOW_SIZE - 64) / 2,
  },
  whiteFadeLogo: {
    width: 64,
    height: 64,
    borderRadius: 999,
  },
  whiteFadeBrand: {
    fontFamily: FONTS.extraBold,
    fontSize: 20,
    letterSpacing: 2,
    color: COLORS.textAccent,
  },
  whiteFadeQuote: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    fontStyle: 'italic',
    color: 'rgba(245,236,214,0.7)',
    textAlign: 'center',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  logo: {
    borderRadius: 999,
  },
  brand: {
    color: COLORS.textOnDark,
    fontFamily: FONTS.extraBold,
    letterSpacing: 2,
    flexShrink: 1,
  },
  sectionTitle: {
    color: COLORS.textAccent,
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
});
