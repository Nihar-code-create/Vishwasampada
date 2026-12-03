import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import GlassSurface from './GlassSurface';
import QuitGameButton from './QuitGameButton';
import { COLORS, FONTS } from '../constants/theme';
import { useStreak } from '../contexts/StreakContext';
import {
  MAX_LEVEL,
  MIN_LEVEL,
  QUESTIONS_PER_ROUND,
  SECONDS_PER_WORD,
  generateRound,
} from '../lib/wordScramble';

const STAGE = { SETUP: 'setup', PLAYING: 'playing', WON: 'won', LOST: 'lost' };
const SOLVE_PAUSE_MS = 500;

function buildTiles(letters) {
  return letters.map((char, index) => ({ id: index, char, placed: false }));
}

export default function WordScrambleGame({ onQuit }) {
  const { registerWin } = useStreak();

  const [level, setLevel] = useState(MIN_LEVEL);
  const [stage, setStage] = useState(STAGE.SETUP);
  const [round, setRound] = useState([]);
  const [wordIndex, setWordIndex] = useState(0);
  const [tiles, setTiles] = useState([]);
  const [slots, setSlots] = useState([]);
  const [solved, setSolved] = useState(false);

  const timeoutRef = useRef(null);
  const progress = useSharedValue(1);
  const currentWord = round[wordIndex];

  useEffect(() => {
    if (stage !== STAGE.PLAYING || !currentWord) return undefined;

    setTiles(buildTiles(currentWord.letters));
    setSlots(Array(currentWord.word.length).fill(null));
    setSolved(false);

    progress.value = 1;
    progress.value = withTiming(0, { duration: SECONDS_PER_WORD * 1000, easing: Easing.linear });

    timeoutRef.current = setTimeout(() => {
      setStage(STAGE.LOST);
    }, SECONDS_PER_WORD * 1000);

    return () => clearTimeout(timeoutRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, wordIndex]);

  const startRound = () => {
    setRound(generateRound(level));
    setWordIndex(0);
    setStage(STAGE.PLAYING);
  };

  const handleCorrect = () => {
    clearTimeout(timeoutRef.current);
    setSolved(true);
    const isLast = wordIndex === round.length - 1;
    setTimeout(() => {
      if (isLast) {
        setStage(STAGE.WON);
        registerWin();
      } else {
        setWordIndex((i) => i + 1);
      }
    }, SOLVE_PAUSE_MS);
  };

  const handleTilePress = (tileId) => {
    if (stage !== STAGE.PLAYING || solved) return;
    const tile = tiles.find((t) => t.id === tileId);
    if (!tile || tile.placed) return;
    const emptyIndex = slots.findIndex((s) => s === null);
    if (emptyIndex === -1) return;

    const nextSlots = slots.slice();
    nextSlots[emptyIndex] = tileId;

    setSlots(nextSlots);
    setTiles((prev) => prev.map((t) => (t.id === tileId ? { ...t, placed: true } : t)));

    if (!nextSlots.includes(null)) {
      const attempt = nextSlots.map((id) => tiles.find((t) => t.id === id).char).join('');
      if (currentWord.accepted.includes(attempt)) {
        handleCorrect();
      }
    }
  };

  const handleSlotPress = (slotIndex) => {
    if (stage !== STAGE.PLAYING || solved) return;
    const tileId = slots[slotIndex];
    if (tileId === null || tileId === undefined) return;
    const nextSlots = slots.slice();
    nextSlots[slotIndex] = null;
    setSlots(nextSlots);
    setTiles((prev) => prev.map((t) => (t.id === tileId ? { ...t, placed: false } : t)));
  };

  const handleClear = () => {
    if (stage !== STAGE.PLAYING || solved || !currentWord) return;
    setSlots(Array(currentWord.word.length).fill(null));
    setTiles((prev) => prev.map((t) => ({ ...t, placed: false })));
  };

  const barStyle = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));

  if (stage === STAGE.SETUP) {
    return (
      <GlassSurface radius={24} intensity={55} contentStyle={styles.content}>
        <Text style={styles.heading}>Word Scramble</Text>
        <Text style={styles.subheading}>
          Pick a level, then tap the scrambled letters in order to spell each word before time
          runs out.
        </Text>

        <View style={styles.setupBlock}>
          <Text style={styles.label}>Level</Text>
          <View style={styles.levelRow}>
            <Pressable
              style={styles.stepButton}
              onPress={() => setLevel((l) => Math.max(MIN_LEVEL, l - 1))}
              hitSlop={8}
            >
              <Ionicons name="remove" size={18} color={COLORS.textPrimary} />
            </Pressable>
            <Text style={styles.levelValue}>{level}</Text>
            <Pressable
              style={styles.stepButton}
              onPress={() => setLevel((l) => Math.min(MAX_LEVEL, l + 1))}
              hitSlop={8}
            >
              <Ionicons name="add" size={18} color={COLORS.textPrimary} />
            </Pressable>
          </View>
          <View style={styles.levelTrack}>
            <View
              style={[
                styles.levelFill,
                { width: `${((level - MIN_LEVEL) / (MAX_LEVEL - MIN_LEVEL)) * 100}%` },
              ]}
            />
          </View>
        </View>

        <Pressable style={styles.primaryButton} onPress={startRound}>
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

  if (stage === STAGE.PLAYING && currentWord) {
    return (
      <GlassSurface radius={24} intensity={55} contentStyle={styles.content}>
        <View style={styles.playHeader}>
          <View style={styles.playHeaderLeft}>
            <QuitGameButton onPress={onQuit} />
            <Text style={styles.progressText}>
              Word {wordIndex + 1}/{QUESTIONS_PER_ROUND}
            </Text>
          </View>
          <Text style={styles.levelBadge}>Level {level}</Text>
        </View>

        <View style={styles.timerTrack}>
          <Animated.View style={[styles.timerFill, barStyle]} />
        </View>

        <View style={styles.slotsRow}>
          {slots.map((tileId, index) => {
            const tile = tileId !== null ? tiles.find((t) => t.id === tileId) : null;
            return (
              <Pressable
                key={index}
                style={[styles.slot, tile && styles.slotFilled, solved && styles.slotSolved]}
                onPress={() => handleSlotPress(index)}
              >
                <Text style={styles.slotText}>{tile ? tile.char : ''}</Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.trayRow}>
          {tiles.map((tile) => (
            <Pressable
              key={tile.id}
              style={[styles.tile, tile.placed && styles.tileHidden]}
              onPress={() => handleTilePress(tile.id)}
              disabled={tile.placed}
            >
              <Text style={styles.tileText}>{tile.char}</Text>
            </Pressable>
          ))}
        </View>

        <Pressable style={styles.clearButton} onPress={handleClear} hitSlop={8}>
          <Ionicons name="refresh-outline" size={14} color="rgba(0,0,0,0.55)" />
          <Text style={styles.clearButtonText}>Clear</Text>
        </Pressable>
      </GlassSurface>
    );
  }

  const isWin = stage === STAGE.WON;

  return (
    <GlassSurface radius={24} intensity={55} contentStyle={styles.content}>
      <Ionicons
        name={isWin ? 'trophy' : 'close-circle'}
        size={40}
        color={isWin ? '#d4af37' : '#b91c1c'}
      />
      <Text style={styles.heading}>{isWin ? 'Round Complete!' : 'Out of Time'}</Text>
      <Text style={styles.subheading}>
        {isWin
          ? `You unscrambled all ${QUESTIONS_PER_ROUND} words at level ${level}.`
          : `You reached word ${wordIndex + 1} of ${QUESTIONS_PER_ROUND}. Spell each word within ${SECONDS_PER_WORD} seconds to win the round.`}
      </Text>

      {!isWin && currentWord && (
        <View style={styles.answerReveal}>
          <Text style={styles.answerRevealLabel}>The word was</Text>
          <Text style={styles.answerRevealWord}>{currentWord.word}</Text>
        </View>
      )}

      <Pressable style={styles.primaryButton} onPress={startRound}>
        <LinearGradient
          colors={COLORS.indicator}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.primaryButtonFill}
        >
          <Text style={styles.primaryButtonText}>{isWin ? 'Play Again' : 'Retry'}</Text>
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
  answerReveal: {
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 14,
    backgroundColor: 'rgba(185,28,28,0.1)',
  },
  answerRevealLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: 'rgba(0,0,0,0.5)',
    marginBottom: 4,
  },
  answerRevealWord: {
    fontFamily: FONTS.extraBold,
    fontSize: 22,
    letterSpacing: 2,
    color: '#b91c1c',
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
  timerTrack: {
    width: '100%',
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(0,0,0,0.08)',
    overflow: 'hidden',
  },
  timerFill: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: '#ff7a1a',
  },
  slotsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  slot: {
    width: 34,
    height: 40,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.2)',
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotFilled: {
    borderStyle: 'solid',
    borderColor: 'rgba(0,0,0,0.25)',
    backgroundColor: 'rgba(212,175,55,0.22)',
  },
  slotSolved: {
    backgroundColor: 'rgba(34,150,80,0.3)',
    borderColor: 'rgba(34,150,80,0.5)',
  },
  slotText: {
    fontFamily: FONTS.extraBold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  trayRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  tile: {
    width: 38,
    height: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f1e2c2',
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.18)',
  },
  tileHidden: {
    opacity: 0,
  },
  tileText: {
    fontFamily: FONTS.extraBold,
    fontSize: 18,
    color: '#1c1408',
  },
  clearButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.05)',
  },
  clearButtonText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: 'rgba(0,0,0,0.6)',
  },
});
