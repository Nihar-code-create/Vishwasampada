import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';

const FEATURES = [
  { title: 'New Arrivals', name: 'sparkles-outline' },
  { title: 'Special Offers', name: 'pricetag-outline' },
  { title: "What's New", name: 'flash-outline' },
];

export default function FeatureBanner() {
  const [slideWidth, setSlideWidth] = useState(0);

  return (
    <GlassSurface radius={28} intensity={45} contentStyle={styles.content}>
      <View onLayout={(e) => setSlideWidth(e.nativeEvent.layout.width)}>
        {slideWidth > 0 && (
          <ScrollView
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            snapToInterval={slideWidth}
            decelerationRate="fast"
          >
            {FEATURES.map((feature) => (
              <View key={feature.title} style={[styles.slide, { width: slideWidth }]}>
                <LinearGradient
                  colors={COLORS.placeholder}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.image}
                >
                  <Ionicons name={feature.name} size={36} color="#ffffff" />
                </LinearGradient>
                <Text style={styles.caption}>{feature.title}</Text>
              </View>
            ))}
          </ScrollView>
        )}
      </View>
    </GlassSurface>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: 12,
  },
  slide: {
    alignItems: 'center',
  },
  image: {
    width: '100%',
    height: 130,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  caption: {
    marginTop: 10,
    color: COLORS.textPrimary,
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    letterSpacing: 0.4,
  },
});
