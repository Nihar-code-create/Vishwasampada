import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';

// Shown when lib/backendHealth.js gives up reaching the API. Before this
// existed the app simply waited out IntroAnimation's 45s anti-deadlock
// timer and then opened into a UI where every single request failed
// silently — which reads, to a user or a Play reviewer, as a broken app
// rather than as "you're offline". An explicit, retryable state is also
// what Play's pre-launch report needs to see on a device that can't reach
// eu-north-1.
export default function BackendUnavailableScreen({ onRetry, retrying }) {
  return (
    <View style={styles.root}>
      <LinearGradient colors={[COLORS.deepMaroon, COLORS.crimson]} style={StyleSheet.absoluteFill} />

      <View style={styles.content}>
        <GlassSurface style={styles.card} contentStyle={styles.cardContent} radius={24}>
          <View style={styles.iconWrap}>
            <Ionicons name="cloud-offline-outline" size={28} color={COLORS.crimson} />
          </View>

          <Text style={styles.title}>Can't reach Vishwasampada</Text>
          <Text style={styles.subtitle}>
            We couldn't connect to the Vishwasampada servers. This is usually a network
            problem — check your internet connection and try again.
          </Text>

          <Pressable style={styles.retryButton} onPress={onRetry} disabled={retrying}>
            <LinearGradient
              colors={COLORS.indicator}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.retryFill}
            >
              {retrying ? (
                <ActivityIndicator color="#1c1408" />
              ) : (
                <Text style={styles.retryText}>Try again</Text>
              )}
            </LinearGradient>
          </Pressable>
        </GlassSurface>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
  },
  cardContent: {
    padding: 24,
  },
  iconWrap: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: 'rgba(185,28,28,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {
    fontFamily: FONTS.bold,
    fontSize: 20,
    color: COLORS.textPrimary,
    marginBottom: 8,
  },
  subtitle: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: COLORS.mutedInk,
    lineHeight: 19,
    marginBottom: 20,
  },
  retryButton: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  retryFill: {
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#1c1408',
  },
});
