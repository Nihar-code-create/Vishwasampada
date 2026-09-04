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
    <GlassSurface radius={18} intensity={40} contentStyle={styles.content}>
      <Text style={styles.label}>Quote of the Day</Text>
      <Text style={styles.quote}>&ldquo;{quote.text}&rdquo;</Text>
      <Text style={styles.author}>— {quote.author}</Text>

      <Pressable style={styles.refreshButton} onPress={handleRefresh} hitSlop={10}>
        <Animated.View style={iconStyle}>
          <Ionicons name="refresh-outline" size={16} color={COLORS.textPrimary} />
        </Animated.View>
      </Pressable>
    </GlassSurface>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingTop: 12,
    paddingHorizontal: 16,
    paddingBottom: 16,
    paddingRight: 36,
  },
  label: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: 'rgba(0,0,0,0.5)',
    marginBottom: 6,
  },
  quote: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textPrimary,
  },
  author: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: 'rgba(0,0,0,0.55)',
    marginTop: 6,
  },
  refreshButton: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
});
