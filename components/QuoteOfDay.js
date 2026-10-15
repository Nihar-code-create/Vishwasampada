import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';
import { QUOTES } from '../constants/quotes';

function dailyIndex() {
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 0);
  const dayOfYear = Math.floor((now - start) / 86400000);
  return dayOfYear % QUOTES.length;
}

function nextRandomIndex(exclude) {
  if (QUOTES.length <= 1) return 0;
  let index = exclude;
  while (index === exclude) {
    index = Math.floor(Math.random() * QUOTES.length);
  }
  return index;
}

export default function QuoteOfDay() {
  const [index, setIndex] = useState(dailyIndex);
  const rotation = useSharedValue(0);
  const quote = QUOTES[index];

  const handleRefresh = () => {
    setIndex((current) => nextRandomIndex(current));
    rotation.value = withTiming(rotation.value + 360, { duration: 450 });
  };

  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value}deg` }],
  }));

  return (
    <GlassSurface radius={20} contentStyle={styles.content}>
      <View style={styles.headRow}>
        <Text style={styles.label}>Today's quote</Text>
        <Pressable style={styles.refreshButton} onPress={handleRefresh} hitSlop={10}>
          <Animated.View style={iconStyle}>
            <Ionicons name="refresh-outline" size={19} color={COLORS.crimson} />
          </Animated.View>
        </Pressable>
      </View>
      <Text style={styles.quote}>&ldquo;{quote.text}&rdquo;</Text>
      <Text style={styles.author}>— {quote.author}</Text>
    </GlassSurface>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: 16,
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  label: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: COLORS.labelPink,
    flex: 1,
  },
  quote: {
    fontFamily: FONTS.medium,
    fontSize: 16,
    lineHeight: 22,
    color: COLORS.ink,
    marginTop: 8,
  },
  author: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: COLORS.mutedInk,
    marginTop: 6,
  },
  refreshButton: {
    width: 32,
    height: 32,
    marginTop: -6,
    marginRight: -6,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
