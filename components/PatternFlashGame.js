import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import GlassSurface from './GlassSurface';
import QuitGameButton from './QuitGameButton';
import { COLORS, FONTS } from '../constants/theme';
import { useStreak } from '../contexts/StreakContext';
import {
  MAX_SPEED,
  MIN_SPEED,
  ROUND_WIN_THRESHOLD,
  TILE_COUNT,
  loadBestRound,
  nextStep,
  saveBestRound,
  stepDurationMs,
} from '../lib/patternFlash';

const STAGE = { SETUP: 'setup', SHOWING: 'showing', INPUT: 'input', LOST: 'lost' };
const TAP_FLASH_MS = 220;
const ROUND_PAUSE_MS = 700;

const TILES = [
  { base: '#1f9d55', lit: '#3fe88a', sound: require('../assets/Sounds/patternFlash/tone-green.wav') },
  { base: '#d7263d', lit: '#ff5c74', sound: require('../assets/Sounds/patternFlash/tone-red.wav') },
  { base: '#d69e05', lit: '#ffd84d', sound: require('../assets/Sounds/patternFlash/tone-yellow.wav') },
  { base: '#1a56db', lit: '#5b93ff', sound: require('../assets/Sounds/patternFlash/tone-blue.wav') },
];
const WRONG_SOUND = require('../assets/Sounds/patternFlash/tone-wrong.wav');

// Both native modules below need an app rebuild to actually exist (same
// reasoning as AlarmSoundPicker.js's lazy expo-audio/expo-document-picker
// imports) — a top-level import would crash any build made before this
// feature shipped. Cache the module after the first successful import so
// repeated taps don't re-run the dynamic import.
let audioModule;
let hapticsModule;

async function getAudio() {
  if (audioModule !== undefined) return audioModule;
  try {
    audioModule = await import('expo-audio');
  } catch {
    audioModule = null;
  }
  return audioModule;
}

async function getHaptics() {
  if (hapticsModule !== undefined) return hapticsModule;
  try {
    hapticsModule = await import('expo-haptics');
  } catch {
    hapticsModule = null;
  }
  return hapticsModule;
}

async function playSound(source) {
  const audio = await getAudio();
  if (!audio) return;
  try {
    const player = audio.createAudioPlayer(source);
    player.play();
  } catch {
    // Playback backend unavailable on this platform/build — tones are a
    // nice-to-have, never block gameplay on them.
  }
}

async function tapHaptic(ok) {
  const haptics = await getHaptics();
  if (!haptics) return;
  try {
    if (ok) {
      await haptics.impactAsync(haptics.ImpactFeedbackStyle.Light);
    } else {
      await haptics.notificationAsync(haptics.NotificationFeedbackType.Error);
    }
  } catch {
    // No-op if the device/platform can't vibrate.
  }
}

function FlashTile({ index, size, lit, disabled, onPress }) {
  const glow = useSharedValue(0);
  const tile = TILES[index];

  useEffect(() => {
    glow.value = withTiming(lit ? 1 : 0, { duration: 120, easing: Easing.out(Easing.quad) });
  }, [lit]);

  const overlayStyle = useAnimatedStyle(() => ({ opacity: glow.value }));

  return (
    <Pressable
      style={[styles.tile, { width: size, height: size, backgroundColor: tile.base }]}
      onPress={() => onPress(index)}
      disabled={disabled}
    >
      <Animated.View
        style={[styles.tileOverlay, { backgroundColor: tile.lit }, overlayStyle]}
      />
    </Pressable>
  );
}

export default function PatternFlashGame({ onQuit }) {
  const { width } = useWindowDimensions();
  const { registerWin } = useStreak();

  const boardWidth = Math.min(220, width - 120);
  const tileGap = 10;
  const tileSize = Math.floor((boardWidth - tileGap) / 2);

  const [speed, setSpeed] = useState(MIN_SPEED);
  const [stage, setStage] = useState(STAGE.SETUP);
  const [sequence, setSequence] = useState([]);
  const [round, setRound] = useState(0);
  const [activeTile, setActiveTile] = useState(null);
  const [lastResult, setLastResult] = useState(null);
  const [bestRound, setBestRound] = useState(null);

  const inputIndexRef = useRef(0);
  const wonRef = useRef(false);
  const timeoutsRef = useRef([]);

  useEffect(() => {
    loadBestRound().then(setBestRound);
  }, []);

  useEffect(() => () => timeoutsRef.current.forEach(clearTimeout), []);

  const schedule = (fn, delay) => {
    const id = setTimeout(fn, delay);
    timeoutsRef.current.push(id);
  };

  const clearSchedule = () => {
    timeoutsRef.current.forEach(clearTimeout);
    timeoutsRef.current = [];
  };

  const playback = (seq) => {
    clearSchedule();
    setStage(STAGE.SHOWING);
    setActiveTile(null);
    const duration = stepDurationMs(speed);

    seq.forEach((tileIndex, i) => {
      schedule(() => {
        setActiveTile(tileIndex);
        playSound(TILES[tileIndex].sound);
      }, i * duration);
      schedule(() => setActiveTile(null), i * duration + duration * 0.7);
    });

    schedule(() => {
      inputIndexRef.current = 0;
      setStage(STAGE.INPUT);
    }, seq.length * duration);
  };

  const startGame = () => {
    wonRef.current = false;
    setLastResult(null);
    const seq = [nextStep()];
    setSequence(seq);
    setRound(1);
    playback(seq);
  };

  const endGame = (clearedRounds) => {
    setStage(STAGE.LOST);
    tapHaptic(false);
    playSound(WRONG_SOUND);
    const isNewBest = bestRound === null || clearedRounds > bestRound;
    setLastResult({ clearedRounds, isNewBest });
    if (isNewBest) {
      setBestRound(clearedRounds);
      saveBestRound(clearedRounds);
    }
  };

  const handleTilePress = (tileIndex) => {
    if (stage !== STAGE.INPUT) return;

    setActiveTile(tileIndex);
    schedule(() => setActiveTile(null), TAP_FLASH_MS);
    playSound(TILES[tileIndex].sound);

    const expected = sequence[inputIndexRef.current];
    if (tileIndex !== expected) {
      endGame(round - 1);
      return;
    }
    tapHaptic(true);
    inputIndexRef.current += 1;

    if (inputIndexRef.current === sequence.length) {
      if (round === ROUND_WIN_THRESHOLD && !wonRef.current) {
        wonRef.current = true;
        registerWin();
      }
      schedule(() => {
        const nextSeq = [...sequence, nextStep()];
        setSequence(nextSeq);
        setRound((r) => r + 1);
        playback(nextSeq);
      }, ROUND_PAUSE_MS);
    }
  };

  const speedTrack = (MAX_SPEED - MIN_SPEED) || 1;

  if (stage === STAGE.SETUP) {
    return (
      <GlassSurface radius={24} contentStyle={styles.content}>
        <Text style={styles.heading}>Pattern Flash</Text>
        <Text style={styles.subheading}>
          Watch the tiles light up, then tap them back in the same order. Each round adds one
          more tile to remember.
        </Text>

        {bestRound !== null && (
          <View style={styles.bestBadge}>
            <Ionicons name="trophy-outline" size={14} color="rgba(0,0,0,0.55)" />
            <Text style={styles.bestBadgeText}>Best: {bestRound} round{bestRound === 1 ? '' : 's'}</Text>
          </View>
        )}

        <View style={styles.setupBlock}>
          <Text style={styles.label}>Speed</Text>
          <View style={styles.levelRow}>
            <Pressable
              style={styles.stepButton}
              onPress={() => setSpeed((s) => Math.max(MIN_SPEED, s - 1))}
              hitSlop={8}
            >
              <Ionicons name="remove" size={18} color={COLORS.textPrimary} />
            </Pressable>
            <Text style={styles.levelValue}>{speed}</Text>
            <Pressable
              style={styles.stepButton}
              onPress={() => setSpeed((s) => Math.min(MAX_SPEED, s + 1))}
              hitSlop={8}
            >
              <Ionicons name="add" size={18} color={COLORS.textPrimary} />
            </Pressable>
          </View>
          <View style={styles.levelTrack}>
            <View
              style={[styles.levelFill, { width: `${((speed - MIN_SPEED) / speedTrack) * 100}%` }]}
            />
          </View>
        </View>

        <Pressable style={styles.primaryButton} onPress={startGame}>
          <LinearGradient
            colors={COLORS.indicator}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.primaryButtonFill}
          >
            <Text style={styles.primaryButtonText}>Start</Text>
          </LinearGradient>
        </Pressable>
      </GlassSurface>
    );
  }

  if (stage === STAGE.SHOWING || stage === STAGE.INPUT) {
    return (
      <GlassSurface radius={24} contentStyle={styles.content}>
        <View style={styles.playHeader}>
          <View style={styles.playHeaderLeft}>
            <QuitGameButton onPress={onQuit} />
            <Text style={styles.progressText}>Round {round}</Text>
          </View>
          <Text style={styles.levelBadge}>
            {stage === STAGE.SHOWING ? 'Watch...' : 'Your turn'}
          </Text>
        </View>

        <View style={[styles.grid, { width: boardWidth, gap: tileGap }]}>
          {Array.from({ length: TILE_COUNT }).map((_, index) => (
            <FlashTile
              key={index}
              index={index}
              size={tileSize}
              lit={activeTile === index}
              disabled={stage !== STAGE.INPUT}
              onPress={handleTilePress}
            />
          ))}
        </View>
      </GlassSurface>
    );
  }

  return (
    <GlassSurface radius={24} contentStyle={styles.content}>
      <Ionicons name="close-circle" size={40} color="#b91c1c" />
      <Text style={styles.heading}>Round Over</Text>
      <Text style={styles.subheading}>
        {lastResult?.clearedRounds > 0
          ? `You cleared ${lastResult.clearedRounds} round${lastResult.clearedRounds === 1 ? '' : 's'}.`
          : "You didn't clear a round this time."}
        {lastResult?.isNewBest ? ' New best!' : ''}
      </Text>

      <Pressable style={styles.primaryButton} onPress={startGame}>
        <LinearGradient
          colors={COLORS.indicator}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.primaryButtonFill}
        >
          <Text style={styles.primaryButtonText}>Retry</Text>
        </LinearGradient>
      </Pressable>

      <Pressable style={styles.secondaryButton} onPress={() => setStage(STAGE.SETUP)}>
        <Text style={styles.secondaryButtonText}>Change Settings</Text>
      </Pressable>
    </GlassSurface>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: 20,
    alignItems: 'center',
    gap: 16,
  },
  heading: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  subheading: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    lineHeight: 19,
    color: 'rgba(0,0,0,0.6)',
    textAlign: 'center',
  },
  bestBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.05)',
  },
  bestBadgeText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: 'rgba(0,0,0,0.6)',
  },
  setupBlock: {
    width: '100%',
    gap: 8,
  },
  label: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: 'rgba(0,0,0,0.5)',
  },
  levelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 20,
  },
  stepButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
  levelValue: {
    fontFamily: FONTS.extraBold,
    fontSize: 26,
    color: COLORS.textPrimary,
    minWidth: 40,
    textAlign: 'center',
  },
  levelTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(0,0,0,0.08)',
    overflow: 'hidden',
  },
  levelFill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: '#d4af37',
  },
  primaryButton: {
    width: '100%',
    borderRadius: 16,
    overflow: 'hidden',
  },
  primaryButtonFill: {
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#1c1408',
  },
  secondaryButton: {
    paddingVertical: 8,
  },
  secondaryButtonText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: 'rgba(0,0,0,0.55)',
  },
  playHeader: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  playHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  progressText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  levelBadge: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: 'rgba(0,0,0,0.55)',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  tile: {
    borderRadius: 16,
    overflow: 'hidden',
  },
  tileOverlay: {
    ...StyleSheet.absoluteFillObject,
  },
});
