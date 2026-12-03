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
  OPERATIONS,
  QUESTIONS_PER_ROUND,
  SECONDS_PER_QUESTION,
  generateRound,
} from '../lib/vedicMaths';

const STAGE = { SETUP: 'setup', PLAYING: 'playing', WON: 'won', LOST: 'lost' };

export default function VedicMathsGame({ onQuit }) {
  const { registerWin } = useStreak();

  const [level, setLevel] = useState(MIN_LEVEL);
  const [operation, setOperation] = useState(OPERATIONS[0].key);
  const [stage, setStage] = useState(STAGE.SETUP);
  const [round, setRound] = useState([]);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [feedback, setFeedback] = useState(null);

  const timeoutRef = useRef(null);
  const progress = useSharedValue(1);
  const currentQuestion = round[questionIndex];

  useEffect(() => {
    if (stage !== STAGE.PLAYING) return undefined;

    progress.value = 1;
    progress.value = withTiming(0, {
      duration: SECONDS_PER_QUESTION * 1000,
      easing: Easing.linear,
    });

    timeoutRef.current = setTimeout(() => {
      setStage(STAGE.LOST);
    }, SECONDS_PER_QUESTION * 1000);

    return () => clearTimeout(timeoutRef.current);
  }, [stage, questionIndex]);

  const startRound = () => {
    setRound(generateRound(level, operation));
    setQuestionIndex(0);
    setFeedback(null);
    setStage(STAGE.PLAYING);
  };

  const handleAnswer = (option) => {
    if (stage !== STAGE.PLAYING || feedback) return;
    clearTimeout(timeoutRef.current);

    const correct = option === currentQuestion.answer;
    setFeedback({ selected: option, correct });

    if (!correct) {
      setTimeout(() => setStage(STAGE.LOST), 450);
      return;
    }

    const isLastQuestion = questionIndex === round.length - 1;
    setTimeout(() => {
      if (isLastQuestion) {
        setStage(STAGE.WON);
        registerWin();
      } else {
        setFeedback(null);
        setQuestionIndex((i) => i + 1);
      }
    }, 450);
  };

  const barStyle = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));

  if (stage === STAGE.SETUP) {
    return (
      <GlassSurface radius={24} intensity={55} contentStyle={styles.content}>
        <Text style={styles.heading}>Quick Math Sprint</Text>
        <Text style={styles.subheading}>
          Pick a level and an operation, then solve each equation before the clock runs out.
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

        <View style={styles.setupBlock}>
          <Text style={styles.label}>Operation</Text>
          <View style={styles.opRow}>
            {OPERATIONS.map((op) => (
              <Pressable
                key={op.key}
                style={[styles.opPill, operation === op.key && styles.opPillActive]}
                onPress={() => setOperation(op.key)}
              >
                <Text style={[styles.opSymbol, operation === op.key && styles.opSymbolActive]}>
                  {op.key}
                </Text>
                <Text style={[styles.opLabel, operation === op.key && styles.opLabelActive]}>
                  {op.label}
                </Text>
              </Pressable>
            ))}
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

  if (stage === STAGE.PLAYING && currentQuestion) {
    return (
      <GlassSurface radius={24} intensity={55} contentStyle={styles.content}>
        <View style={styles.playHeader}>
          <View style={styles.playHeaderLeft}>
            <QuitGameButton onPress={onQuit} />
            <Text style={styles.progressText}>
              Question {questionIndex + 1}/{QUESTIONS_PER_ROUND}
            </Text>
          </View>
          <Text style={styles.levelBadge}>Level {level}</Text>
        </View>

        <View style={styles.timerTrack}>
          <Animated.View style={[styles.timerFill, barStyle]} />
        </View>

        <Text style={styles.equation}>{currentQuestion.text} = ?</Text>

        <View style={styles.optionsGrid}>
          {currentQuestion.options.map((option) => {
            const isSelected = feedback?.selected === option;
            const showCorrect = feedback && option === currentQuestion.answer;
            return (
              <Pressable
                key={option}
                style={[
                  styles.optionButton,
                  showCorrect && styles.optionCorrect,
                  isSelected && !feedback.correct && styles.optionWrong,
                ]}
                onPress={() => handleAnswer(option)}
                disabled={!!feedback}
              >
                <Text style={styles.optionText}>{option}</Text>
              </Pressable>
            );
          })}
        </View>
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
          ? `You solved all ${QUESTIONS_PER_ROUND} equations at level ${level}.`
          : `You reached question ${questionIndex + 1} of ${QUESTIONS_PER_ROUND}. Answer each one within ${SECONDS_PER_QUESTION} seconds to win the round.`}
      </Text>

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
  opRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
  },
  opPill: {
    flexBasis: '47%',
    flexGrow: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.05)',
    gap: 2,
  },
  opPillActive: {
    backgroundColor: 'rgba(212,175,55,0.3)',
  },
  opSymbol: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  opSymbolActive: {
    color: '#8a6d1a',
  },
  opLabel: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: 'rgba(0,0,0,0.55)',
  },
  opLabelActive: {
    color: '#8a6d1a',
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
  equation: {
    fontFamily: FONTS.extraBold,
    fontSize: 28,
    color: COLORS.textPrimary,
    marginVertical: 6,
  },
  optionsGrid: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'center',
  },
  optionButton: {
    flexBasis: '45%',
    flexGrow: 1,
    paddingVertical: 16,
    borderRadius: 14,
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.05)',
  },
  optionCorrect: {
    backgroundColor: 'rgba(34,150,80,0.35)',
  },
  optionWrong: {
    backgroundColor: 'rgba(185,28,28,0.3)',
  },
  optionText: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
});
