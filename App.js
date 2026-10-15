import { useEffect, useRef, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useFonts } from 'expo-font';
import { NotoSans_400Regular } from '@expo-google-fonts/noto-sans/400Regular';
import { NotoSans_500Medium } from '@expo-google-fonts/noto-sans/500Medium';
import { NotoSans_600SemiBold } from '@expo-google-fonts/noto-sans/600SemiBold';
import { NotoSans_700Bold } from '@expo-google-fonts/noto-sans/700Bold';
import { NotoSans_800ExtraBold } from '@expo-google-fonts/noto-sans/800ExtraBold';
import { NotoSansTelugu_600SemiBold } from '@expo-google-fonts/noto-sans-telugu/600SemiBold';
import FluidGlassBackground from './components/FluidGlassBackground';
import PageTransition from './components/PageTransition';
import PageScreen from './components/PageScreen';
import StreakCelebration from './components/StreakCelebration';
import WaterAlarmModal from './components/WaterAlarmModal';
import SideMenu from './components/SideMenu';
import BottomBar from './components/BottomBar';
import SudokuScreen from './components/SudokuScreen';
import MatchstickScreen from './components/MatchstickScreen';
import VedicMathsScreen from './components/VedicMathsScreen';
import MemoryCardsScreen from './components/MemoryCardsScreen';
import WordScrambleScreen from './components/WordScrambleScreen';
import ServerUrlScreen from './components/ServerUrlScreen';
import { AuthProvider } from './contexts/AuthContext';
import { StreakProvider } from './contexts/StreakContext';
import { NotificationsProvider } from './contexts/NotificationsContext';
import { COLORS } from './constants/theme';
import { ensureFirstOpenRecorded } from './lib/firstOpen';
import { hasBaseUrl, onBaseUrlChange } from './lib/serverConfig';

const FORWARD_DUR = 900;
const BACK_DUR = Math.round(FORWARD_DUR * 0.85);

export default function App() {
  const [fontsLoaded] = useFonts({
    NotoSans_400Regular,
    NotoSans_500Medium,
    NotoSans_600SemiBold,
    NotoSans_700Bold,
    NotoSans_800ExtraBold,
    NotoSansTelugu_600SemiBold,
  });

  const [menuOpen, setMenuOpen] = useState(false);
  const [pageStack, setPageStack] = useState(['home']);
  const activePage = pageStack[pageStack.length - 1];
  const [sudokuOpen, setSudokuOpen] = useState(false);
  const [matchsticksOpen, setMatchsticksOpen] = useState(false);
  const [vedicMathsOpen, setVedicMathsOpen] = useState(false);
  const [memoryCardsOpen, setMemoryCardsOpen] = useState(false);
  const [wordScrambleOpen, setWordScrambleOpen] = useState(false);

  // Gates the whole app behind the one-time (per install, or after
  // clearing it from Account) server-URL setup screen — null while that
  // check is in flight so we don't flash the setup screen for a split
  // second on every launch once a URL is already saved.
  const [serverReady, setServerReady] = useState(null);
  useEffect(() => {
    hasBaseUrl().then(setServerReady);
    // Account > Server URL clears the saved URL when the user switches
    // backends — this reacts by sending them back to the setup screen
    // instead of the app silently failing every request.
    return onBaseUrlChange((url) => setServerReady(!!url));
  }, []);

  const openGame = (key) => {
    if (key === 'sudoku') setSudokuOpen(true);
    if (key === 'matchsticks') setMatchsticksOpen(true);
    if (key === 'vedicmaths') setVedicMathsOpen(true);
    if (key === 'memorycards') setMemoryCardsOpen(true);
    if (key === 'wordscramble') setWordScrambleOpen(true);
  };

  // Drives PageTransition's "push" animation: which screen is on its way
  // out (null once the transition has finished) and which direction it's
  // leaving in. Depth in pageStack decides the direction — growing the
  // stack pushes forward, shrinking it (including jumping back to home)
  // plays in reverse.
  const [transitionPrev, setTransitionPrev] = useState(null);
  const [transitionDir, setTransitionDir] = useState('fwd');
  const transitionTimeout = useRef(null);

  const runTransition = (nextStack, direction) => {
    clearTimeout(transitionTimeout.current);
    setTransitionDir(direction);
    setTransitionPrev(activePage);
    setPageStack(nextStack);
    const duration = direction === 'fwd' ? FORWARD_DUR : BACK_DUR;
    // Matches the design doc: the outgoing layer is removed once the
    // animation ends, rather than relying on Reanimated's (finished)
    // callback — the same reasoning the old whiteFade cover used, so a
    // second navigation firing mid-animation can't leave this stuck.
    transitionTimeout.current = setTimeout(() => setTransitionPrev(null), duration + 40);
  };

  // Deliberately doesn't wait for `transitionPrev` to clear before
  // starting another transition — tapping a second destination while the
  // first is still animating retargets immediately (the in-flight screen
  // becomes the new outgoing layer) rather than being dropped, which
  // otherwise left the app stuck on the first tap's page when someone
  // navigated twice in quick succession.
  const navigateTo = (key) => {
    if (!key || key === activePage) return;
    const nextStack = key === 'home' ? ['home'] : [...pageStack, key];
    runTransition(nextStack, nextStack.length > pageStack.length ? 'fwd' : 'back');
  };

  const goBack = () => {
    if (pageStack.length <= 1) return;
    runTransition(pageStack.slice(0, -1), 'back');
  };

  useEffect(() => () => clearTimeout(transitionTimeout.current), []);

  // Records the app's first-ever open on this device once, so Screen Time
  // knows when to stop showing "from tomorrow" and start showing real numbers.
  useEffect(() => {
    ensureFirstOpenRecorded();
  }, []);

  if (!fontsLoaded || serverReady === null) {
    return <View style={styles.root} />;
  }

  if (!serverReady) {
    return (
      <GestureHandlerRootView style={styles.gestureRoot}>
        <ServerUrlScreen onSaved={() => setServerReady(true)} />
        <StatusBar style="light" translucent backgroundColor="transparent" />
      </GestureHandlerRootView>
    );
  }

  return (
    <GestureHandlerRootView style={styles.gestureRoot}>
      <AuthProvider>
        <StreakProvider>
          <NotificationsProvider>
            <SafeAreaProvider>
              <View style={styles.root}>
                <FluidGlassBackground />

                <View style={styles.safe}>
                  <PageTransition
                    activePage={activePage}
                    prevPage={transitionPrev}
                    direction={transitionDir}
                    renderPage={(pageKey) => (
                      <PageScreen
                        pageKey={pageKey}
                        onNavigate={navigateTo}
                        onMenu={() => setMenuOpen(true)}
                        onBack={goBack}
                        onOpenGame={openGame}
                      />
                    )}
                  />

                  <BottomBar activePage={activePage} onNavigate={navigateTo} />
                </View>

                <SudokuScreen visible={sudokuOpen} onClose={() => setSudokuOpen(false)} />

                <MatchstickScreen visible={matchsticksOpen} onClose={() => setMatchsticksOpen(false)} />

                <VedicMathsScreen visible={vedicMathsOpen} onClose={() => setVedicMathsOpen(false)} />

                <MemoryCardsScreen visible={memoryCardsOpen} onClose={() => setMemoryCardsOpen(false)} />

                <WordScrambleScreen visible={wordScrambleOpen} onClose={() => setWordScrambleOpen(false)} />

                {/* Rendered after BottomBar so the side menu panel layers on
                    top of it when open. */}
                <SideMenu
                  visible={menuOpen}
                  onClose={() => setMenuOpen(false)}
                  onNavigate={navigateTo}
                />

                <StreakCelebration />

                <WaterAlarmModal />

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
    backgroundColor: COLORS.deepMaroon,
    overflow: 'hidden',
  },
  safe: {
    flex: 1,
  },
});
