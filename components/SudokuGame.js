import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import QuitGameButton from './QuitGameButton';
import { COLORS, FONTS } from '../constants/theme';
import { useStreak } from '../contexts/StreakContext';
import { generatePuzzle, findConflictIndices } from '../lib/sudoku';

const CLUES = 34;
const THIN_LINE = 'rgba(0,0,0,0.2)';
const THICK_LINE = '#000000';

export default function SudokuGame({ onQuit }) {
  const { width } = useWindowDimensions();
  const cellSize = Math.floor(Math.min(320, width - 96) / 9);
  const boardSize = cellSize * 9;
  const cellFontSize = Math.max(12, Math.floor(cellSize * 0.52));

  const [game, setGame] = useState(() => generatePuzzle(CLUES));
  const [values, setValues] = useState(() => game.puzzle.slice());
  const [selected, setSelected] = useState(null);

  const { puzzle, solution } = game;
  const conflicts = useMemo(() => findConflictIndices(values), [values]);
  const won = useMemo(() => values.every((v, i) => v === solution[i]), [values, solution]);

  const { registerWin } = useStreak();
  const wonRef = useRef(false);
  useEffect(() => {
    if (won && !wonRef.current) {
      wonRef.current = true;
      registerWin();
    } else if (!won) {
      wonRef.current = false;
    }
  }, [won, registerWin]);

  const newGame = () => {
    const next = generatePuzzle(CLUES);
    setGame(next);
    setValues(next.puzzle.slice());
    setSelected(null);
  };

  const handleCellPress = (index) => {
    if (puzzle[index] !== 0) return;
    setSelected(index);
  };

  const handleNumberPress = (num) => {
    if (selected === null || puzzle[selected] !== 0) return;
    setValues((prev) => {
      const next = prev.slice();
      next[selected] = next[selected] === num ? 0 : num;
      return next;
    });
  };

  const handleClear = () => {
    if (selected === null || puzzle[selected] !== 0) return;
    setValues((prev) => {
      const next = prev.slice();
      next[selected] = 0;
      return next;
    });
  };

  const selectedRow = selected !== null ? Math.floor(selected / 9) : null;
  const selectedCol = selected !== null ? selected % 9 : null;
  const selectedBox =
    selected !== null ? Math.floor(selectedRow / 3) * 3 + Math.floor(selectedCol / 3) : null;
  const selectedValue = selected !== null ? values[selected] : 0;

  return (
    <GlassSurface radius={24} intensity={55} contentStyle={styles.content}>
      <View style={styles.header}>
        <QuitGameButton onPress={onQuit} />
        <Pressable style={styles.newGameButton} onPress={newGame} hitSlop={10}>
          <Ionicons name="refresh-outline" size={15} color={COLORS.textPrimary} />
          <Text style={styles.newGameText}>New Game</Text>
        </Pressable>
      </View>

      {won && (
        <View style={styles.winBanner}>
          <Text style={styles.winText}>Solved! Nicely done.</Text>
        </View>
      )}

      <View style={[styles.board, { width: boardSize, height: boardSize }]}>
        {Array.from({ length: 9 }, (_, row) => (
          <View key={row} style={styles.boardRow}>
            {Array.from({ length: 9 }, (_, col) => {
              const index = row * 9 + col;
              const value = values[index];
              const box = Math.floor(row / 3) * 3 + Math.floor(col / 3);
              const isGiven = puzzle[index] !== 0;
              const isSelected = selected === index;
              const isPeer =
                selected !== null &&
                !isSelected &&
                (row === selectedRow || col === selectedCol || box === selectedBox);
              const isSameValue = selectedValue !== 0 && value === selectedValue && !isSelected;
              const isConflict = conflicts.has(index) && value !== 0;

              return (
                <Pressable
                  key={index}
                  onPress={() => handleCellPress(index)}
                  style={[
                    styles.cell,
                    {
                      width: cellSize,
                      height: cellSize,
                      borderRightWidth: col === 8 ? 0 : col % 3 === 2 ? 2 : 1,
                      borderBottomWidth: row === 8 ? 0 : row % 3 === 2 ? 2 : 1,
                      borderRightColor: col % 3 === 2 ? THICK_LINE : THIN_LINE,
                      borderBottomColor: row % 3 === 2 ? THICK_LINE : THIN_LINE,
                    },
                    isSelected && styles.cellSelected,
                    !isSelected && isPeer && styles.cellPeer,
                    !isSelected && isSameValue && styles.cellSameValue,
                  ]}
                >
                  {value !== 0 && (
                    <Text
                      style={[
                        styles.cellText,
                        { fontSize: cellFontSize, lineHeight: cellFontSize },
                        isGiven ? styles.cellTextGiven : styles.cellTextUser,
                        isConflict && styles.cellTextConflict,
                      ]}
                      numberOfLines={1}
                    >
                      {value}
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>

      <View style={styles.numberPad}>
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => (
          <Pressable key={num} style={styles.numberButton} onPress={() => handleNumberPress(num)}>
            <Text style={styles.numberButtonText}>{num}</Text>
          </Pressable>
        ))}
        <Pressable style={styles.numberButton} onPress={handleClear} hitSlop={4}>
          <Ionicons name="backspace-outline" size={17} color={COLORS.textPrimary} />
        </Pressable>
      </View>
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
  board: {
    flexDirection: 'column',
    borderWidth: 2,
    borderColor: THICK_LINE,
    borderRadius: 12,
    overflow: 'hidden',
  },
  boardRow: {
    flexDirection: 'row',
  },
  cell: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  cellSelected: {
    backgroundColor: 'rgba(212,175,55,0.38)',
  },
  cellPeer: {
    backgroundColor: 'rgba(212,175,55,0.14)',
  },
  cellSameValue: {
    backgroundColor: 'rgba(212,175,55,0.24)',
  },
  cellText: {
    fontFamily: FONTS.semiBold,
    textAlign: 'center',
    includeFontPadding: false,
  },
  cellTextGiven: {
    color: '#000000',
  },
  cellTextUser: {
    color: '#8a6d1a',
  },
  cellTextConflict: {
    color: '#b91c1c',
  },
  numberPad: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 16,
  },
  numberButton: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
  numberButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
});
