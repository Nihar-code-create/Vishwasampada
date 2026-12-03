import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import MemoryCard from './MemoryCard';
import QuitGameButton from './QuitGameButton';
import { COLORS, FONTS } from '../constants/theme';
import { useStreak } from '../contexts/StreakContext';
import {
  GRID_COLUMNS,
  TOTAL_CARDS,
  formatDuration,
  generateDeck,
  loadBestTime,
  saveBestTime,
} from '../lib/memoryCards';

const GRID_GAP = 10;
const MATCH_PAUSE_MS = 500;
const MISMATCH_PAUSE_MS = 800;

export default function MemoryCardsGame({ onQuit }) {
  const { width } = useWindowDimensions();
  const boardWidth = Math.min(340, width - 96);
  const cellSize = Math.floor((boardWidth - GRID_GAP * (GRID_COLUMNS - 1)) / GRID_COLUMNS);

  const { registerWin } = useStreak();

  const [deck, setDeck] = useState(() => generateDeck());
  const [revealedIds, setRevealedIds] = useState([]);
  const [matchedIds, setMatchedIds] = useState(() => new Set());
  const [bin, setBin] = useState([]);
  const [busy, setBusy] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [bestMs, setBestMs] = useState(null);
  const [lastResult, setLastResult] = useState(null);
  const wonRef = useRef(false);
  const startTimeRef = useRef(null);
  const intervalRef = useRef(null);

  const allMatched = matchedIds.size === TOTAL_CARDS;

  useEffect(() => {
    loadBestTime().then(setBestMs);
  }, []);

  useEffect(() => () => clearInterval(intervalRef.current), []);

  useEffect(() => {
    if (allMatched && !wonRef.current) {
      wonRef.current = true;
      registerWin();
      clearInterval(intervalRef.current);

      const finalMs = startTimeRef.current !== null ? Date.now() - startTimeRef.current : elapsedMs;
      setElapsedMs(finalMs);

      const isNewBest = bestMs === null || finalMs < bestMs;
      setLastResult({ ms: finalMs, isNewBest });
      if (isNewBest) {
        setBestMs(finalMs);
        saveBestTime(finalMs);
      }
    }
  }, [allMatched, registerWin, bestMs, elapsedMs]);

  const newGame = () => {
    setDeck(generateDeck());
    setRevealedIds([]);
    setMatchedIds(new Set());
    setBin([]);
    setBusy(false);
    wonRef.current = false;
    clearInterval(intervalRef.current);
    startTimeRef.current = null;
    setElapsedMs(0);
    setLastResult(null);
  };

  const handleCardPress = (card) => {
    if (busy || revealedIds.includes(card.id) || matchedIds.has(card.id)) return;

    if (startTimeRef.current === null) {
      startTimeRef.current = Date.now();
      intervalRef.current = setInterval(() => {
        setElapsedMs(Date.now() - startTimeRef.current);
      }, 250);
    }

    if (revealedIds.length === 0) {
      setRevealedIds([card.id]);
      return;
    }

    const firstId = revealedIds[0];
    const firstCard = deck.find((c) => c.id === firstId);
    const isMatch = firstCard.symbol === card.symbol;

    setRevealedIds([firstId, card.id]);
    setBusy(true);

    setTimeout(() => {
      if (isMatch) {
        setMatchedIds((prev) => {
          const next = new Set(prev);
          next.add(firstId);
          next.add(card.id);
          return next;
        });
        setBin((prev) => [...prev, firstCard.symbol]);
      }
      setRevealedIds([]);
      setBusy(false);
    }, isMatch ? MATCH_PAUSE_MS : MISMATCH_PAUSE_MS);
  };

  const grid = useMemo(
    () =>
      deck.map((card) => (
        <MemoryCard
          key={card.id}
          size={cellSize}
          symbol={card.symbol}
          revealed={revealedIds.includes(card.id) || matchedIds.has(card.id)}
          matched={matchedIds.has(card.id)}
          disabled={busy}
          onPress={() => handleCardPress(card)}
        />
      )),
    [deck, cellSize, revealedIds, matchedIds, busy]
  );

  return (
    <GlassSurface radius={24} intensity={55} contentStyle={styles.content}>
      <View style={styles.header}>
        <View style={styles.timerRow}>
          <View style={styles.timerBlock}>
            <Text style={styles.timerLabel}>Time</Text>
            <Text style={styles.timerValue}>{formatDuration(elapsedMs)}</Text>
          </View>
          <View style={styles.timerBlock}>
            <Text style={styles.timerLabel}>Best</Text>
            <Text style={styles.timerValue}>{bestMs !== null ? formatDuration(bestMs) : '--:--'}</Text>
          </View>
        </View>
        <View style={styles.headerActions}>
          <QuitGameButton onPress={onQuit} />
          <Pressable style={styles.newGameButton} onPress={newGame} hitSlop={10}>
            <Ionicons name="refresh-outline" size={15} color={COLORS.textPrimary} />
            <Text style={styles.newGameText}>New Game</Text>
          </Pressable>
        </View>
      </View>

      {allMatched && (
        <View style={styles.winBanner}>
          <Text style={styles.winText}>
            All pairs matched in {formatDuration(lastResult?.ms ?? elapsedMs)}!
            {lastResult?.isNewBest ? ' New best time!' : ''}
          </Text>
        </View>
      )}

      <View style={styles.binRow}>
        <Text style={styles.binLabel}>Cards Bin</Text>
        <View style={styles.binChips}>
          {bin.length === 0 ? (
            <Text style={styles.binEmpty}>No matches yet</Text>
          ) : (
            bin.map((symbol, index) => (
              <Text key={`${symbol}-${index}`} style={styles.binChip}>
                {symbol}
              </Text>
            ))
          )}
        </View>
      </View>

      <View style={[styles.grid, { width: boardWidth, gap: GRID_GAP }]}>{grid}</View>
    </GlassSurface>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: 16,
    alignItems: 'center',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
    marginBottom: 14,
  },
  timerRow: {
    flexDirection: 'row',
    gap: 16,
  },
  timerBlock: {
    alignItems: 'flex-start',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  timerLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 10,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: 'rgba(0,0,0,0.45)',
  },
  timerValue: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  newGameButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
  newGameText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: COLORS.textPrimary,
  },
  winBanner: {
    alignSelf: 'stretch',
    marginBottom: 12,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(212,175,55,0.25)',
    alignItems: 'center',
  },
  winText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  binRow: {
    width: '100%',
    marginBottom: 14,
    padding: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.05)',
  },
  binLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: 'rgba(0,0,0,0.5)',
    marginBottom: 6,
  },
  binChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  binChip: {
    fontSize: 18,
  },
  binEmpty: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: 'rgba(0,0,0,0.45)',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
});
