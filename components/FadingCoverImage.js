import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { FONTS } from '../constants/theme';
import { useCachedUri } from '../lib/mediaCache';

// Keeps the <Image> fully transparent until it has completely finished
// loading, then fades it in — so a slow connection never shows a half
// -painted cover, only the placeholder followed by a clean fade to the
// finished image. `cacheCategory`/`cacheId` are optional — when both are
// given, the cover is cached to a local file (lib/mediaCache.js) keyed by
// that id, so it loads instantly from disk on every later view even once
// the signed S3 url backing `uri` has expired; omit them and this behaves
// exactly as before.
export default function FadingCoverImage({ uri, cacheCategory, cacheId, style, imageStyle }) {
  const resolvedUri = useCachedUri(cacheCategory, cacheId, uri);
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
        source={{ uri: resolvedUri }}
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
