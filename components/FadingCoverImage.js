import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { FONTS } from '../constants/theme';

// Keeps the <Image> fully transparent until it has completely finished
// loading, then fades it in — so a slow connection never shows a half
// -painted cover, only the placeholder followed by a clean fade to the
// finished image.
export default function FadingCoverImage({ uri, style, imageStyle }) {
  const [status, setStatus] = useState('loading'); // 'loading' | 'loaded' | 'error'
  const opacity = useSharedValue(0);

  const animatedStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

  const handleLoad = () => {
    setStatus('loaded');
    opacity.value = withTiming(1, { duration: 300 });
  };

  return (
    <View style={[styles.wrap, style]}>
      {status !== 'loaded' && (
        <View style={styles.placeholder}>
          {status === 'error' ? (
            <Ionicons name="image-outline" size={18} color="rgba(0,0,0,0.35)" />
          ) : (
            <>
              <ActivityIndicator size="small" color="rgba(0,0,0,0.4)" />
              <Text style={styles.placeholderText}>Fetching cover</Text>
            </>
          )}
        </View>
      )}
      <Animated.Image
        source={{ uri }}
        style={[StyleSheet.absoluteFillObject, imageStyle, animatedStyle]}
        onLoad={handleLoad}
        onError={() => setStatus('error')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    overflow: 'hidden',
  },
  placeholder: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.06)',
    gap: 4,
  },
  placeholderText: {
    fontFamily: FONTS.medium,
    fontSize: 9,
    color: 'rgba(0,0,0,0.45)',
    textAlign: 'center',
  },
});
