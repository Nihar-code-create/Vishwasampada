import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { FONTS } from '../constants/theme';

// Purely cosmetic, cycling on a timer independent of real load state (same
// reasoning as the progress bar above) — their only job is reassuring
// whoever's watching that the app hasn't frozen during the (sometimes long,
// e.g. a cold Aurora resume) wait for `ready`. Each one sits for a full
// MESSAGE_CYCLE_MS instead of flicking by instantly — "Connecting to
// database" isn't part of this cycle at all; it's a one-time final message
// (see FAST_FILL_TARGET below) that takes over once the bar finishes its
// quick opening climb and settles into the slow trickle, and is never
// cycled back out of.
const CYCLE_MESSAGES = ['Loading interface', 'Loading variables', 'Connecting to AI models'];
const DB_MESSAGE = 'Connecting to database';
const MESSAGE_CYCLE_MS = 10000;
const DOT_CYCLE_MS = 400;

const ICON_SIZE = 116;
const ICON_JUMP_MS = 650;
const TITLE_DELAY = ICON_JUMP_MS + 150;
const TITLE_MS = 450;
const CREDIT_DELAY = TITLE_DELAY + 250;
const CREDIT_MS = 400;
// Once the wordmark/credit are in, the progress bar fades in and starts
// climbing on its own — it isn't actually tied to real load progress
// (there's no per-step signal worth surfacing). It climbs in two stages
// instead of filling to one fixed number and parking there: a quick,
// confident opening climb (FAST_FILL_TARGET), then a slow, steady trickle
// the rest of the way to TRICKLE_TARGET that keeps the number visibly
// rising for virtually the whole wait — covering the full 0-100% range
// in a way that actually reads as "working", rather than stopping dead at
// a fixed percentage while `ready` is still false. Deliberately never
// reaches 100 on its own — only `complete()` (once `ready` is true) takes
// it there, at whatever point along the trickle it's currently at.
const BAR_DELAY = CREDIT_DELAY + CREDIT_MS + 150;
const BAR_FADE_MS = 300;
const FAST_FILL_MS = 1200;
const FAST_FILL_TARGET = 55;
const TRICKLE_MS = 40000;
const TRICKLE_TARGET = 99;
const COMPLETE_MS = 260;
const HOLD_AT_100_MS = 260;
const FADE_OUT_MS = 500;
// Backstop: `ready` also waits on a real AWS connectivity check (see
// App.js's backendHealthy effect), which now gives up on its own after
// ~25s and renders BackendUnavailableScreen rather than retrying forever.
// So this is purely a last-resort anti-deadlock release, and it sits just
// past that deadline — long enough never to cut a genuine retry (or a cold
// Aurora resume, ~15s on its own) short, short enough that nobody watches
// a splash screen for the old 45 seconds before being told anything.
const MAX_WAIT_MS = 30000;
// A small extra margin past the fade-out's own declared duration before the
// JS-timer backstop calls onFinish on its own — see the comment on
// finishOnceRef below for why this exists alongside the animation callback.
const FADE_OUT_BACKSTOP_MARGIN_MS = 120;

// Plays once, directly on top of the app's own FluidGlassBackground — that
// background is already mounted behind this (App.js renders it first and
// keeps it mounted for the whole app), so there's no separate backdrop to
// color-match or hand off to. The icon rises from the bottom edge to centre
// and settles, the wordmark and "by Nokto" fade in under it, then a progress
// bar climbs while the real app (fonts, server check) finishes loading
// behind the scenes; once `ready` flips true the bar snaps to 100%, holds
// briefly, and the whole group fades out together — which, since the real
// content has been sitting ready underneath the entire time, reads as the
// home screen fading in rather than this overlay disappearing.
//
// Uses React Native's core Animated API (not react-native-reanimated) on
// purpose: this is a one-shot, non-interactive sequence, so there's no need
// for worklets.
//
// `ready` and the icon/title/credit entrance are intentionally on two
// independent timelines: the entrance is cosmetic and starts the moment this
// mounts, while the bar's completion only depends on plain JS timers (set
// below) rather than on that entrance animation's own completion callback.
// On a real device a native-driven Animated sequence can occasionally stall
// without ever calling back (seen as: the icon never settles, and the app
// never appears because onFinish was waiting on that callback) — decoupling
// the two means a glitch in the decorative entrance can't strand the whole
// app behind an invisible splash.
export default function IntroAnimation({ ready, onFinish }) {
  const { height } = useWindowDimensions();
  // useWindowDimensions can momentarily report 0 on native during a cold
  // start (before the root view has been measured) — mounting this as the
  // very first thing the app renders makes that window more likely to be
  // hit, not less. Falling back to a sane constant keeps the icon's start
  // position a real distance below centre instead of collapsing to
  // "already there", which read as "the icon didn't jump" on device.
  const safeHeight = height > 0 ? height : 700;
  const startOffset = safeHeight / 2 - ICON_SIZE / 2 - 56;

  const iconY = useRef(new Animated.Value(startOffset)).current;
  const titleOpacity = useRef(new Animated.Value(0)).current;
  const creditOpacity = useRef(new Animated.Value(0)).current;
  const barOpacity = useRef(new Animated.Value(0)).current;
  const progress = useRef(new Animated.Value(0)).current;
  const overlayOpacity = useRef(new Animated.Value(1)).current;

  const [percent, setPercent] = useState(0);
  const [messageIndex, setMessageIndex] = useState(0);
  const [dbMessageShown, setDbMessageShown] = useState(false);
  const [dotCount, setDotCount] = useState(0);
  const readyRef = useRef(ready);
  const barShownRef = useRef(false);
  const completingRef = useRef(false);
  const finishedRef = useRef(false);
  const dbMessageShownRef = useRef(false);
  const messageTimerRef = useRef(null);
  const dotTimerRef = useRef(null);

  const finishOnce = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    if (onFinish) onFinish();
  };

  const complete = () => {
    if (completingRef.current) return;
    completingRef.current = true;
    clearInterval(messageTimerRef.current);
    clearInterval(dotTimerRef.current);
    Animated.timing(progress, {
      toValue: 100,
      duration: COMPLETE_MS,
      easing: Easing.out(Easing.quad),
      useNativeDriver: false,
    }).start();
    setTimeout(() => {
      Animated.timing(overlayOpacity, {
        toValue: 0,
        duration: FADE_OUT_MS,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }).start(finishOnce);
      // Backstop in case the native-driven fade's completion callback above
      // never fires on this device — the app still has to come through.
      setTimeout(finishOnce, FADE_OUT_MS + FADE_OUT_BACKSTOP_MARGIN_MS);
    }, COMPLETE_MS + HOLD_AT_100_MS);
  };

  useEffect(() => {
    readyRef.current = ready;
    if (ready && barShownRef.current) complete();
  }, [ready]);

  useEffect(() => {
    const percentListener = progress.addListener(({ value }) => {
      setPercent(Math.round(value));
      // Once the quick opening climb finishes and the bar settles into its
      // slow trickle, lock onto "Connecting to database" for the rest of
      // the wait — a one-time final message, not part of the regular
      // cycle below, and it never gets cycled back out of.
      if (value >= FAST_FILL_TARGET && !dbMessageShownRef.current) {
        dbMessageShownRef.current = true;
        clearInterval(messageTimerRef.current);
        setDbMessageShown(true);
      }
    });

    // Cosmetic entrance — independent of readiness.
    Animated.parallel([
      Animated.timing(iconY, {
        toValue: 0,
        duration: ICON_JUMP_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.delay(TITLE_DELAY),
        Animated.timing(titleOpacity, {
          toValue: 1,
          duration: TITLE_MS,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
      Animated.sequence([
        Animated.delay(CREDIT_DELAY),
        Animated.timing(creditOpacity, {
          toValue: 1,
          duration: CREDIT_MS,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    ]).start();

    const barTimer = setTimeout(() => {
      barShownRef.current = true;
      Animated.timing(barOpacity, {
        toValue: 1,
        duration: BAR_FADE_MS,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }).start();
      Animated.sequence([
        Animated.timing(progress, {
          toValue: FAST_FILL_TARGET,
          duration: FAST_FILL_MS,
          easing: Easing.out(Easing.quad),
          useNativeDriver: false,
        }),
        // Linear, not eased — a steady, honest crawl that never visibly
        // decelerates into looking stuck again near the end.
        Animated.timing(progress, {
          toValue: TRICKLE_TARGET,
          duration: TRICKLE_MS,
          easing: Easing.linear,
          useNativeDriver: false,
        }),
      ]).start();
      messageTimerRef.current = setInterval(() => {
        setMessageIndex((i) => (i + 1) % CYCLE_MESSAGES.length);
      }, MESSAGE_CYCLE_MS);
      dotTimerRef.current = setInterval(() => {
        setDotCount((d) => (d + 1) % 4);
      }, DOT_CYCLE_MS);
      if (readyRef.current) complete();
    }, BAR_DELAY);

    // Hard cap: don't let a hung readiness check strand the app behind the
    // splash forever.
    const safetyTimer = setTimeout(() => {
      readyRef.current = true;
      if (barShownRef.current) complete();
    }, MAX_WAIT_MS);

    return () => {
      clearTimeout(barTimer);
      clearTimeout(safetyTimer);
      clearInterval(messageTimerRef.current);
      clearInterval(dotTimerRef.current);
      progress.removeListener(percentListener);
    };
  }, []);

  return (
    <Animated.View style={[styles.wrap, { opacity: overlayOpacity }]}>
      <Animated.Image
        source={require('../assets/icon.png')}
        style={[styles.icon, { transform: [{ translateY: iconY }] }]}
      />
      <Animated.Text style={[styles.title, { opacity: titleOpacity }]}>Vishwasampada</Animated.Text>
      <Animated.Text style={[styles.credit, { opacity: creditOpacity }]}>Powered by Nokto</Animated.Text>

      <Animated.View style={[styles.barWrap, { opacity: barOpacity }]}>  
        <Text style={styles.statusText}>
          {dbMessageShown ? DB_MESSAGE : CYCLE_MESSAGES[messageIndex]}
          {'.'.repeat(dotCount)}
        </Text>
        <View style={styles.barTrack}>
          <Animated.View
            style={[
              styles.barFill,
              {
                width: progress.interpolate({
                  inputRange: [0, 100],
                  outputRange: ['0%', '100%'],
                }),
              },
            ]}
          />
        </View>
        <Animated.Text style={styles.barPercent}>{percent}%</Animated.Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 999,
    elevation: 999,
  },
  icon: {
    width: ICON_SIZE,
    height: ICON_SIZE,
    borderRadius: 26,
  },
  title: {
    marginTop: 22,
    fontFamily: FONTS.bold,
    fontSize: 26,
    letterSpacing: 0.4,
    color: '#ffffff',
  },
  credit: {
    marginTop: 8,
    alignSelf: 'center',
    textAlign: 'center',
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: 'rgba(255,255,255,0.75)',
  },
  barWrap: {
    position: 'absolute',
    bottom: 44,
    alignItems: 'center',
  },
  statusText: {
    width: 220,
    marginBottom: 10,
    textAlign: 'center',
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: 'rgba(255,255,255,0.65)',
  },
  barTrack: {
    width: 150,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.18)',
    overflow: 'hidden',
  },
  barFill: {
    height: 4,
    borderRadius: 2,
    backgroundColor: '#ffffff',
  },
  barPercent: {
    marginTop: 8,
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: 'rgba(255,255,255,0.65)',
  },
});
