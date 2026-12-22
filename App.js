import { useEffect, useRef, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { BackHandler, Linking, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useFonts } from 'expo-font';
import { Manrope_400Regular } from '@expo-google-fonts/manrope/400Regular';
import { Manrope_500Medium } from '@expo-google-fonts/manrope/500Medium';
import { Manrope_600SemiBold } from '@expo-google-fonts/manrope/600SemiBold';
import { Manrope_700Bold } from '@expo-google-fonts/manrope/700Bold';
import { Manrope_800ExtraBold } from '@expo-google-fonts/manrope/800ExtraBold';
import { Newsreader_400Regular } from '@expo-google-fonts/newsreader/400Regular';
import { Newsreader_500Medium } from '@expo-google-fonts/newsreader/500Medium';
import { Newsreader_600SemiBold } from '@expo-google-fonts/newsreader/600SemiBold';
import { Newsreader_700Bold } from '@expo-google-fonts/newsreader/700Bold';
// No 800ExtraBold here for any of these four — nothing in the app actually
// renders fonts.extraBold for a translated (non-Latin) string, so loading
// it would just be ~600KB of dead weight across the four scripts combined.
import { NotoSansTelugu_400Regular } from '@expo-google-fonts/noto-sans-telugu/400Regular';
import { NotoSansTelugu_500Medium } from '@expo-google-fonts/noto-sans-telugu/500Medium';
import { NotoSansTelugu_600SemiBold } from '@expo-google-fonts/noto-sans-telugu/600SemiBold';
import { NotoSansTelugu_700Bold } from '@expo-google-fonts/noto-sans-telugu/700Bold';
import { NotoSansDevanagari_400Regular } from '@expo-google-fonts/noto-sans-devanagari/400Regular';
import { NotoSansDevanagari_500Medium } from '@expo-google-fonts/noto-sans-devanagari/500Medium';
import { NotoSansDevanagari_600SemiBold } from '@expo-google-fonts/noto-sans-devanagari/600SemiBold';
import { NotoSansDevanagari_700Bold } from '@expo-google-fonts/noto-sans-devanagari/700Bold';
import { NotoSansTamil_400Regular } from '@expo-google-fonts/noto-sans-tamil/400Regular';
import { NotoSansTamil_500Medium } from '@expo-google-fonts/noto-sans-tamil/500Medium';
import { NotoSansTamil_600SemiBold } from '@expo-google-fonts/noto-sans-tamil/600SemiBold';
import { NotoSansTamil_700Bold } from '@expo-google-fonts/noto-sans-tamil/700Bold';
import { NotoSansKannada_400Regular } from '@expo-google-fonts/noto-sans-kannada/400Regular';
import { NotoSansKannada_500Medium } from '@expo-google-fonts/noto-sans-kannada/500Medium';
import { NotoSansKannada_600SemiBold } from '@expo-google-fonts/noto-sans-kannada/600SemiBold';
import { NotoSansKannada_700Bold } from '@expo-google-fonts/noto-sans-kannada/700Bold';
import FluidGlassBackground from './components/FluidGlassBackground';
import IntroAnimation from './components/IntroAnimation';
import PageTransition from './components/PageTransition';
import PageScreen from './components/PageScreen';
import StreakCelebration from './components/StreakCelebration';
import GiftOverlay from './components/GiftOverlay';
import QuoteNotificationArmer from './components/QuoteNotificationArmer';
import MediaPrefetchWarmer from './components/MediaPrefetchWarmer';
import SideMenu from './components/SideMenu';
import UsernameGate from './components/UsernameGate';
import BottomBar from './components/BottomBar';
import SudokuScreen from './components/SudokuScreen';
import MatchstickScreen from './components/MatchstickScreen';
import VedicMathsScreen from './components/VedicMathsScreen';
import MemoryCardsScreen from './components/MemoryCardsScreen';
import WordScrambleScreen from './components/WordScrambleScreen';
import PatternFlashScreen from './components/PatternFlashScreen';
import ServerUrlScreen from './components/ServerUrlScreen';
import BackendUnavailableScreen from './components/BackendUnavailableScreen';
import { AuthProvider } from './contexts/AuthContext';
import { StreakProvider } from './contexts/StreakContext';
import { GiftProvider } from './contexts/GiftContext';
import { LanguageProvider } from './contexts/LanguageContext';
import { NotificationsProvider } from './contexts/NotificationsContext';
import { COLORS } from './constants/theme';
import { ensureFirstOpenRecorded } from './lib/firstOpen';
import { ensureScheduleMatchesCapability } from './lib/waterReminders';
import { needsServerUrlSetup, onBaseUrlChange } from './lib/serverConfig';
import { waitForBackendHealthy } from './lib/backendHealth';

const FORWARD_DUR = 900;
const BACK_DUR = Math.round(FORWARD_DUR * 0.85);

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
    Manrope_800ExtraBold,
    Newsreader_400Regular,
    Newsreader_500Medium,
    Newsreader_600SemiBold,
    Newsreader_700Bold,
    NotoSansTelugu_400Regular,
    NotoSansTelugu_500Medium,
    NotoSansTelugu_600SemiBold,
    NotoSansTelugu_700Bold,
    NotoSansDevanagari_400Regular,
    NotoSansDevanagari_500Medium,
    NotoSansDevanagari_600SemiBold,
    NotoSansDevanagari_700Bold,
    NotoSansTamil_400Regular,
    NotoSansTamil_500Medium,
    NotoSansTamil_600SemiBold,
    NotoSansTamil_700Bold,
    NotoSansKannada_400Regular,
    NotoSansKannada_500Medium,
    NotoSansKannada_600SemiBold,
    NotoSansKannada_700Bold,
  });

  const [menuOpen, setMenuOpen] = useState(false);
  const [pageStack, setPageStack] = useState(['home']);
  const activePage = pageStack[pageStack.length - 1];
  const [sudokuOpen, setSudokuOpen] = useState(false);
  const [matchsticksOpen, setMatchsticksOpen] = useState(false);
  const [vedicMathsOpen, setVedicMathsOpen] = useState(false);
  const [memoryCardsOpen, setMemoryCardsOpen] = useState(false);
  const [wordScrambleOpen, setWordScrambleOpen] = useState(false);
  const [patternFlashOpen, setPatternFlashOpen] = useState(false);
  // Set by the Home "Unique Features" row so MorePage knows which of its
  // dialogs to auto-open once the tab switch below lands it there; cleared
  // by MorePage itself (via onPendingFeatureHandled) right after it opens.
  const [pendingMoreFeature, setPendingMoreFeature] = useState(null);
  // Same pattern, fed by a shared-content link instead
  // (vishwasampada://video|gallery|book/<id> — see lib/share.js and
  // web/public/share.html, the Netlify-hosted landing page that turns into
  // this scheme link once the app is installed): tells VideosPage/
  // GalleryPage/BooksPage which item to auto-open once the tab switch
  // below lands it there; cleared by that page itself right after it opens.
  const [pendingVideoId, setPendingVideoId] = useState(null);
  const [pendingGalleryId, setPendingGalleryId] = useState(null);
  const [pendingBookId, setPendingBookId] = useState(null);

  // Gates the whole app behind the one-time server-URL setup screen — null
  // while that check is in flight so we don't flash the setup screen for a
  // split second on every launch. In a release build needsServerUrlSetup()
  // is always false (see lib/serverConfig.js), so this resolves straight to
  // true and the setup screen is unreachable; it only exists for pointing a
  // dev build at a local backend.
  const [serverReady, setServerReady] = useState(null);
  // Null while a real AWS connectivity check (see lib/backendHealth.js) is
  // in flight, then true/false. False is a real, rendered state now
  // (BackendUnavailableScreen) rather than something the app pushes past:
  // the check used to retry forever, so an unreachable backend meant a 45s
  // splash followed by a UI where every request failed with no explanation.
  // `healthAttempt` is bumped by the retry button to re-run this effect.
  const [backendHealthy, setBackendHealthy] = useState(null);
  const [healthAttempt, setHealthAttempt] = useState(0);
  // Distinct from `backendHealthy === null`: a manual retry re-enters the
  // "checking" state, but the unavailable screen has to stay mounted
  // (showing a spinner) while that runs, instead of briefly handing over to
  // the real app and then snapping back.
  const [retryingHealth, setRetryingHealth] = useState(false);
  const backendCheckCancelledRef = useRef(false);
  useEffect(() => {
    if (serverReady !== true) return undefined;
    backendCheckCancelledRef.current = false;
    setBackendHealthy(null);
    waitForBackendHealthy(backendCheckCancelledRef).then((healthy) => {
      if (backendCheckCancelledRef.current) return;
      setBackendHealthy(healthy);
      setRetryingHealth(false);
    });
    return () => {
      backendCheckCancelledRef.current = true;
    };
  }, [serverReady, healthAttempt]);

  const retryBackendHealth = () => {
    setRetryingHealth(true);
    setHealthAttempt((n) => n + 1);
  };
  // Plays once per app process (not per account/session) right as the real
  // UI mounts — see IntroAnimation. The real content starts fully hidden
  // (opacity 0, untouchable) behind it: only the shared FluidGlassBackground
  // shows through for the whole intro, then — once the intro's icon/text
  // group has entirely finished fading out — contentOpacity fades the real
  // app in. Kept as a plain opacity rather than tied to introDone directly
  // so the content's own fade-in can run as its own timed step right after
  // the intro's fade-out, rather than the two crossfading into each other.
  const [introDone, setIntroDone] = useState(false);
  const contentOpacity = useSharedValue(0);
  const handleIntroFinish = () => {
    setIntroDone(true);
    contentOpacity.value = withTiming(1, { duration: 450, easing: Easing.out(Easing.quad) });
  };
  const contentStyle = useAnimatedStyle(() => ({ opacity: contentOpacity.value }));
  useEffect(() => {
    needsServerUrlSetup().then((needed) => setServerReady(!needed));
    // Account > Server URL changes the saved URL when a dev build switches
    // backends — re-resolve the gate, and re-run the health check against
    // whatever the new URL is.
    return onBaseUrlChange(() => {
      needsServerUrlSetup().then((needed) => setServerReady(!needed));
      setHealthAttempt((n) => n + 1);
    });
  }, []);

  const openGame = (key) => {
    if (key === 'sudoku') setSudokuOpen(true);
    if (key === 'matchsticks') setMatchsticksOpen(true);
    if (key === 'vedicmaths') setVedicMathsOpen(true);
    if (key === 'memorycards') setMemoryCardsOpen(true);
    if (key === 'wordscramble') setWordScrambleOpen(true);
    if (key === 'patternflash') setPatternFlashOpen(true);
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

  // Home "Unique Features" row -> switch to the More tab (bottom bar
  // animates the same way any other tab switch does) and tell MorePage
  // which dialog to open once it lands. If already on 'more', navigateTo
  // no-ops but pendingMoreFeature still changes, so MorePage's effect
  // still opens the dialog — just without a tab-switch animation.
  const openMoreFeature = (key) => {
    setPendingMoreFeature(key);
    navigateTo('more');
  };

  // Android's hardware/gesture Back. Nothing ever registered a handler for
  // it, so the system default applied everywhere: Back finished the
  // Activity. In practice that meant Back closed the entire app from any
  // sub-page, from the open side menu, and from inside a game — throwing
  // away the game in progress. Dialogs were never affected, because they
  // are real <Modal>s and Android routes the press to the Modal's own
  // window (onRequestClose) without it ever reaching this listener; that
  // is exactly why this only needs to cover the things that are plain
  // animated Views rather than Modals.
  //
  // Precedence runs from the top layer down, matching the render order at
  // the bottom of this file: the side menu is drawn over the game screens,
  // which are drawn over the page stack. Returning false — on 'home' with
  // nothing open — is what still lets Back exit the app the normal way,
  // rather than trapping the user inside it.
  const gameOverlays = [
    [sudokuOpen, setSudokuOpen],
    [matchsticksOpen, setMatchsticksOpen],
    [vedicMathsOpen, setVedicMathsOpen],
    [memoryCardsOpen, setMemoryCardsOpen],
    [wordScrambleOpen, setWordScrambleOpen],
    [patternFlashOpen, setPatternFlashOpen],
  ];
  const handleHardwareBack = () => {
    if (menuOpen) {
      setMenuOpen(false);
      return true;
    }
    const openOverlay = gameOverlays.find(([isOpen]) => isOpen);
    if (openOverlay) {
      // Same path the game's own back chevron takes (onClose) — none of
      // them confirm before quitting, so there is nothing extra to run.
      openOverlay[1](false);
      return true;
    }
    if (pageStack.length > 1) {
      goBack();
      return true;
    }
    return false;
  };
  // Held in a ref for the same reason navigateToRef below is: the listener
  // is subscribed exactly once for the component's lifetime and always
  // calls the current handler, instead of being torn down and re-added
  // every time any of the eight pieces of state it reads changes.
  const handleHardwareBackRef = useRef(handleHardwareBack);
  handleHardwareBackRef.current = handleHardwareBack;
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () =>
      handleHardwareBackRef.current()
    );
    return () => subscription.remove();
  }, []);

  useEffect(() => () => clearTimeout(transitionTimeout.current), []);

  // Records the app's first-ever open on this device once, so Screen Time
  // knows when to stop showing "from tomorrow" and start showing real numbers.
  useEffect(() => {
    ensureFirstOpenRecorded();
  }, []);

  // Upgrades an already-enabled water reminder schedule onto the native
  // lock-screen alarm the moment a build that actually has it is installed
  // — see ensureScheduleMatchesCapability's own comment for why this can't
  // just wait for the user to retoggle the setting themselves.
  useEffect(() => {
    ensureScheduleMatchesCapability();
  }, []);

  // A shared-content link opens straight into that item. Two URL shapes
  // reach this listener:
  //  - vishwasampada://video|gallery|book/<id> — the custom scheme
  //    web/public/share.html falls back to trying first (see lib/share.js);
  //    always handled, whether or not Android App Links are set up.
  //  - https://(www.)viswasampada.com/v|g|b/<id> — a verified Android App
  //    Link (see app.json's android.intentFilters + the
  //    assetlinks.json served at web/public/.well-known/) handed straight to
  //    the app by the OS, with no website involved at all. Requires a
  //    build that actually has the intentFilters (an OTA update alone
  //    can't add them) and Android's verification to have completed on
  //    device, which can take up to ~20s after install.
  // getInitialURL covers a cold start (app not running yet when the link
  // was tapped), the 'url' event covers tapping one while already open.
  // navigateToRef exists purely so the listener (added once, for the
  // component's whole lifetime) always calls the current navigateTo
  // rather than the one closed over at mount, without re-subscribing the
  // native listener on every render just to stay fresh.
  const navigateToRef = useRef(navigateTo);
  navigateToRef.current = navigateTo;
  useEffect(() => {
    const APP_LINK_KIND = { v: 'video', g: 'gallery', b: 'book' };
    const openContentFromUrl = (url) => {
      if (!url) return;
      const schemeMatch = url.match(/^vishwasampada:\/\/(video|gallery|book)\/([^/?#]+)/);
      const appLinkMatch = url.match(/^https:\/\/(?:www\.)?viswasampada\.com\/(v|g|b)\/([^/?#]+)/);
      const kind = schemeMatch ? schemeMatch[1] : appLinkMatch ? APP_LINK_KIND[appLinkMatch[1]] : null;
      const id = schemeMatch ? schemeMatch[2] : appLinkMatch ? appLinkMatch[2] : null;
      if (!kind || !id) return;
      if (kind === 'video') {
        setPendingVideoId(id);
        navigateToRef.current('videos');
      } else if (kind === 'gallery') {
        setPendingGalleryId(id);
        navigateToRef.current('gallery');
      } else if (kind === 'book') {
        setPendingBookId(id);
        navigateToRef.current('ebooks');
      }
    };
    Linking.getInitialURL().then(openContentFromUrl);
    const subscription = Linking.addEventListener('url', (event) => openContentFromUrl(event.url));
    return () => subscription.remove();
  }, []);

  // useFonts rejects the WHOLE batch if even one font fails to load, and
  // the old code only ever checked the success flag — a single bad/slow
  // font among the 25 loaded here would leave fontsLoaded stuck at false
  // forever, with the app stuck on this blank view and no error shown
  // anywhere. Proceeding on error too (logged, not swallowed) means a
  // font problem degrades to system-fallback fonts instead of a dead app.
  if (fontError) {
    console.error('Font loading failed, continuing with fallback fonts:', fontError);
  }
  // True once fonts + the saved-server-URL lookup have both settled — gates
  // mounting the content tree at all (which then shows either the
  // server-URL setup screen or the real app). Mounting doesn't itself need
  // the backend to be reachable yet — the real app underneath stays hidden
  // by the intro overlay regardless (contentOpacity/introDone below) — so
  // this is intentionally separate from introReady.
  const appReady = (fontsLoaded || !!fontError) && serverReady !== null;
  // What IntroAnimation's progress bar is actually tracking: fonts +
  // server-URL settled, AND the AWS connectivity check having *settled* —
  // succeeded or definitively failed. A failure releases the splash just
  // like a success does, because there's now a real screen behind it
  // explaining the failure; holding the splash longer would only delay
  // showing the user something actionable.
  const introReady = appReady && (serverReady === false || backendHealthy !== null);

  return (
    <GestureHandlerRootView style={styles.gestureRoot}>
      <View style={styles.root}>
        <FluidGlassBackground />

        {appReady && (
          <Animated.View
            style={[styles.content, contentStyle]}
            pointerEvents={introDone ? 'auto' : 'none'}
          >
            {!serverReady ? (
              <ServerUrlScreen onSaved={() => setServerReady(true)} />
            ) : backendHealthy === false || retryingHealth ? (
              <BackendUnavailableScreen retrying={retryingHealth} onRetry={retryBackendHealth} />
            ) : (
              <LanguageProvider>
              <AuthProvider>
                <StreakProvider>
                  <GiftProvider>
                  <NotificationsProvider>
                    <SafeAreaProvider>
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
                              onOpenMoreFeature={openMoreFeature}
                              pendingMoreFeature={pendingMoreFeature}
                              onPendingFeatureHandled={() => setPendingMoreFeature(null)}
                              pendingVideoId={pendingVideoId}
                              onPendingVideoHandled={() => setPendingVideoId(null)}
                              pendingGalleryId={pendingGalleryId}
                              onPendingGalleryHandled={() => setPendingGalleryId(null)}
                              pendingBookId={pendingBookId}
                              onPendingBookHandled={() => setPendingBookId(null)}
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

                      <PatternFlashScreen visible={patternFlashOpen} onClose={() => setPatternFlashOpen(false)} />

                      {/* Rendered after BottomBar so the side menu panel layers on
                          top of it when open. */}
                      <SideMenu
                        visible={menuOpen}
                        onClose={() => setMenuOpen(false)}
                        onNavigate={navigateTo}
                      />

                      <UsernameGate />

                      <StreakCelebration />

                      <GiftOverlay />

                      <QuoteNotificationArmer />

                      <MediaPrefetchWarmer />
                    </SafeAreaProvider>
                  </NotificationsProvider>
                  </GiftProvider>
                </StreakProvider>
              </AuthProvider>
              </LanguageProvider>
            )}
          </Animated.View>
        )}

        {/* Rendered last so it sits on top of everything else, and mounted
            from the very first frame rather than waiting on appReady — it's
            what the user sees while fonts/server-check are still in
            flight, with its own progress bar reflecting appReady. */}
        {!introDone && <IntroAnimation ready={introReady} onFinish={handleIntroFinish} />}

        <StatusBar style="light" translucent backgroundColor="transparent" />
      </View>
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
  content: {
    flex: 1,
  },
});
