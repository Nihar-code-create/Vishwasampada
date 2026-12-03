import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import MatchstickPiece from './MatchstickPiece';
import QuitGameButton from './QuitGameButton';
import { COLORS, FONTS } from '../constants/theme';
import { useStreak } from '../contexts/StreakContext';
import {
  ALL_DIGIT_SEGMENTS,
  ALL_OPERATOR_SEGMENTS,
  DIGIT_SEGMENT_ORIENTATION,
  OPERATOR_SEGMENT_ORIENTATION,
  generatePuzzle,
  readCells,
} from '../lib/matchsticks';

const OP_LABEL = { '+': '+', '-': '−', '×': '×' };

function buildGeometry(scale) {
  const CELL_W = Math.round(60 * scale);
  const CELL_H = Math.round(98 * scale);
  const EQ_W = Math.round(36 * scale);
  const GAP = Math.round(16 * scale);
  const THICK = Math.max(7, Math.round(10 * scale));
  const PAD = Math.max(2, Math.round(4 * scale));
  const halfV = (CELL_H - THICK - 4) / 2;
  // Extra inset on every side so a matchstick's protruding head (and its
  // border) always has room to render fully, even at the board's edges.
  const EDGE_PAD = Math.max(14, Math.round(THICK * 1.8));

  const digitLocal = {
    top: { x: PAD, y: 0 + EDGE_PAD, w: CELL_W - 2 * PAD, h: THICK },
    bottom: { x: PAD, y: CELL_H - THICK + EDGE_PAD, w: CELL_W - 2 * PAD, h: THICK },
    mid: { x: PAD, y: (CELL_H - THICK) / 2 + EDGE_PAD, w: CELL_W - 2 * PAD, h: THICK },
    topL: { x: 0, y: THICK + EDGE_PAD, w: THICK, h: halfV },
    topR: { x: CELL_W - THICK, y: THICK + EDGE_PAD, w: THICK, h: halfV },
    botL: { x: 0, y: CELL_H / 2 + 2 + EDGE_PAD, w: THICK, h: halfV },
    botR: { x: CELL_W - THICK, y: CELL_H / 2 + 2 + EDGE_PAD, w: THICK, h: halfV },
  };

  const operatorLocal = {
    horiz: digitLocal.mid,
    // Center the vertical stroke on the horizontal stroke's midline so a
    // '+' crosses through the middle instead of resting on top of it.
    vert: {
      x: (CELL_W - THICK) / 2,
      y: digitLocal.mid.y + THICK / 2 - halfV / 2,
      w: THICK,
      h: halfV,
    },
  };

  const equalsLocal = {
    eqTop: { x: (EQ_W - (EQ_W - 8)) / 2, y: CELL_H * 0.34 + EDGE_PAD, w: EQ_W - 8, h: THICK },
    eqBottom: { x: (EQ_W - (EQ_W - 8)) / 2, y: CELL_H * 0.58 + EDGE_PAD, w: EQ_W - 8, h: THICK },
  };

  const cellWidths = [CELL_W, CELL_W, CELL_W, EQ_W, CELL_W];
  const origins = [];
  let x = EDGE_PAD;
  cellWidths.forEach((w) => {
    origins.push(x);
    x += w + GAP;
  });
  const boardWidth = x - GAP + EDGE_PAD;
  const boardHeight = CELL_H + 2 * EDGE_PAD;

  return {
    CELL_W,
    CELL_H,
    EQ_W,
    GAP,
    THICK,
    EDGE_PAD,
    digitLocal,
    operatorLocal,
    equalsLocal,
    origins,
    boardWidth,
    boardHeight,
  };
}

export default function MatchstickGame({ onQuit }) {
  const { width } = useWindowDimensions();
  const viewportWidth = Math.min(360, width - 80);
  const scale = Math.max(0.65, Math.min(1, viewportWidth / 380));
  const geometry = useMemo(() => buildGeometry(scale), [scale]);

  const [puzzle, setPuzzle] = useState(() => generatePuzzle());
  const [sticks, setSticks] = useState(() =>
    Array.from(puzzle.initialFilled).map((key, index) => ({ id: index, slotKey: key }))
  );
  const pieceRefs = useRef({});

  const allSlots = useMemo(() => {
    const slots = [];
    puzzle.slotDefs.forEach((def) => {
      const cellOriginX = geometry.origins[def.cellIndex];
      const local =
        def.cellIndex === 1 ? geometry.operatorLocal[def.segment] : geometry.digitLocal[def.segment];
      slots.push({
        key: `${def.cellIndex}:${def.segment}`,
        orientation: def.orientation,
        rect: { x: cellOriginX + local.x, y: local.y, w: local.w, h: local.h },
      });
    });
    return slots;
  }, [puzzle, geometry]);

  const slotByKey = useMemo(() => {
    const map = {};
    allSlots.forEach((s) => {
      map[s.key] = s;
    });
    return map;
  }, [allSlots]);

  const occupied = useMemo(() => new Set(sticks.map((s) => s.slotKey)), [sticks]);

  const evalResult = useMemo(
    () => readCells(occupied, puzzle.opType, puzzle.operatorMutable),
    [occupied, puzzle]
  );

  const invalidCells = useMemo(() => {
    const set = new Set();
    if (evalResult.a === null) set.add(0);
    if (evalResult.b === null) set.add(2);
    if (evalResult.c === null) set.add(4);
    if (puzzle.operatorMutable && evalResult.op === null) set.add(1);
    return set;
  }, [evalResult, puzzle.operatorMutable]);

  const { registerWin } = useStreak();
  const wonRef = useRef(false);
  useEffect(() => {
    if (evalResult.isTrueEquation && !wonRef.current) {
      wonRef.current = true;
      registerWin();
    } else if (!evalResult.isTrueEquation) {
      wonRef.current = false;
    }
  }, [evalResult.isTrueEquation, registerWin]);

  const snapRadius = Math.max(28, geometry.CELL_W * 0.7);

  const newPuzzle = () => {
    const next = generatePuzzle();
    setPuzzle(next);
    setSticks(Array.from(next.initialFilled).map((key, index) => ({ id: index, slotKey: key })));
  };

  const attemptDrop = (stickId, dx, dy) => {
    const stick = sticks.find((s) => s.id === stickId);
    if (!stick) return;
    const slot = slotByKey[stick.slotKey];
    if (!slot) return;
    const draggedCenter = {
      x: slot.rect.x + slot.rect.w / 2 + dx,
      y: slot.rect.y + slot.rect.h / 2 + dy,
    };

    let best = null;
    let bestDist = snapRadius;
    allSlots.forEach((candidate) => {
      if (candidate.key === stick.slotKey) return;
      if (occupied.has(candidate.key)) return;
      const cx = candidate.rect.x + candidate.rect.w / 2;
      const cy = candidate.rect.y + candidate.rect.h / 2;
      const dist = Math.hypot(cx - draggedCenter.x, cy - draggedCenter.y);
      if (dist < bestDist) {
        bestDist = dist;
        best = candidate;
      }
    });

    if (best) {
      setSticks((prev) => prev.map((s) => (s.id === stickId ? { ...s, slotKey: best.key } : s)));
    } else {
      pieceRefs.current[stickId]?.springBack();
    }
  };

  const renderGhosts = (cellIndex, segments, local) =>
    segments.map((segment) => {
      const rect = local[segment];
      return (
        <View
          key={`ghost-${cellIndex}-${segment}`}
          style={[
            styles.ghost,
            {
              left: geometry.origins[cellIndex] + rect.x,
              top: rect.y,
              width: rect.w,
              height: rect.h,
            },
          ]}
        />
      );
    });

  return (
    <GlassSurface radius={24} intensity={55} contentStyle={styles.content}>
      <View style={styles.header}>
        <QuitGameButton onPress={onQuit} />
        <Pressable style={styles.newGameButton} onPress={newPuzzle} hitSlop={10}>
          <Ionicons name="refresh-outline" size={15} color={COLORS.textPrimary} />
          <Text style={styles.newGameText}>New Puzzle</Text>
        </Pressable>
      </View>

      {evalResult.isTrueEquation && (
        <View style={styles.winBanner}>
          <Text style={styles.winText}>Solved! The equation checks out.</Text>
        </View>
      )}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ width: geometry.boardWidth }}
        style={[styles.boardScroll, { width: Math.min(viewportWidth, geometry.boardWidth) }]}
      >
      <View style={[styles.board, { width: geometry.boardWidth, height: geometry.boardHeight }]}>
        {renderGhosts(0, ALL_DIGIT_SEGMENTS, geometry.digitLocal)}
        {renderGhosts(2, ALL_DIGIT_SEGMENTS, geometry.digitLocal)}
        {renderGhosts(4, ALL_DIGIT_SEGMENTS, geometry.digitLocal)}
        {puzzle.operatorMutable && renderGhosts(1, ALL_OPERATOR_SEGMENTS, geometry.operatorLocal)}

        {!puzzle.operatorMutable && (
          <Text
            style={[
              styles.staticOperator,
              {
                left: geometry.origins[1],
                width: geometry.CELL_W,
                top: geometry.EDGE_PAD + geometry.CELL_H / 2 - 18 * scale,
                fontSize: Math.round(30 * scale),
              },
            ]}
          >
            {OP_LABEL[puzzle.opType]}
          </Text>
        )}

        {['eqTop', 'eqBottom'].map((seg) => {
          const rect = geometry.equalsLocal[seg];
          return (
            <View
              key={seg}
              style={[
                styles.equalsBar,
                {
                  left: geometry.origins[3] + rect.x,
                  top: rect.y,
                  width: rect.w,
                  height: rect.h,
                },
              ]}
            />
          );
        })}

        {sticks.map((stick) => {
          const slot = slotByKey[stick.slotKey];
          if (!slot) return null;
          return (
            <MatchstickPiece
              key={stick.id}
              ref={(el) => {
                pieceRefs.current[stick.id] = el;
              }}
              rect={slot.rect}
              orientation={slot.orientation}
              invalid={invalidCells.has(
                Number.parseInt(stick.slotKey.split(':')[0], 10)
              )}
              onRelease={(dx, dy) => attemptDrop(stick.id, dx, dy)}
            />
          );
        })}
      </View>
      </ScrollView>

      <Text style={styles.hint}>Drag a matchstick onto a highlighted slot to fix the equation.</Text>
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
  boardScroll: {
    flexGrow: 0,
    maxWidth: '100%',
  },
  board: {
    position: 'relative',
  },
  ghost: {
    position: 'absolute',
    backgroundColor: 'rgba(0,0,0,0.06)',
    borderRadius: 3,
  },
  equalsBar: {
    position: 'absolute',
    backgroundColor: '#1c1408',
    borderRadius: 3,
  },
  staticOperator: {
    position: 'absolute',
    textAlign: 'center',
    fontFamily: FONTS.bold,
    fontSize: 30,
    color: COLORS.textPrimary,
  },
  hint: {
    marginTop: 16,
    textAlign: 'center',
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: 'rgba(0,0,0,0.55)',
  },
});
