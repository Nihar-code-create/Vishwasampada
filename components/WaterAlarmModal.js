import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  interpolate,
  Extrapolation,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS } from '../constants/theme';
import { getSettings, resolveAlarmSoundUri } from '../lib/waterReminders';

const THUMB_SIZE = 56;
const TRACK_PADDING = 4;
// How far across the track counts as "off" — doesn't need to reach the
// very end, just clearly past the midpoint and committed to it.
const DISMISS_FRACTION = 0.82;

// Mounted once at the app root (next to StreakCelebration, same
// plain-absolute-overlay + high zIndex approach rather than a native
// Modal — consistent with that component, and avoids the "second stacked
// Modal" touch-delivery issue this codebase has already hit elsewhere).
// Listens for a scheduled water-reminder notification (foreground, or the
// user tapping it) and shows a full-screen "alarm" with a looping sound,
// dismissed only by dragging the slider the whole way across — a stray tap
// can't silence it. See lib/waterReminders.js for the scheduling side.
export default function WaterAlarmModal() {
  const [ringing, setRinging] = useState(null); // { amountMl } | null
  const [trackWidth, setTrackWidth] = useState(0);
  const playerRef = useRef(null);
  const thumbX = useSharedValue(0);
  const chevronPulse = useSharedValue(0);

  useEffect(() => {
    let receivedSub;
    let responseSub;
    let cancelled = false;

    (async () => {
      let Notifications;
      try {
        Notifications = await import('expo-notifications');
      } catch {
        return;
      }
      if (cancelled) return;

      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: true,
          shouldSetBadge: false,
        }),
      });

      const handleData = (data) => {
        if (data?.type === 'water-reminder') {
          setRinging({ amountMl: data.amountMl });
        }
      };

      receivedSub = Notifications.addNotificationReceivedListener((notification) => {
        handleData(notification.request.content.data);
      });
      responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
        handleData(response.notification.request.content.data);
      });
    })();

    return () => {
      cancelled = true;
      receivedSub?.remove();
      responseSub?.remove();
    };
  }, []);

  useEffect(() => {
    if (!ringing) return undefined;
    thumbX.value = 0;
    let cancelled = false;

    (async () => {
      let audio;
      try {
        audio = await import('expo-audio');
      } catch {
        return;
      }
      // An alarm that silent mode mutes or that another app's audio ducks
      // out isn't an alarm — take exclusive focus and ignore the iOS
      // silent switch, same as the system Clock app would.
      await audio
        .setAudioModeAsync({
          playsInSilentMode: true,
          interruptionMode: 'doNotMix',
          shouldPlayInBackground: true,
        })
        .catch(() => {});
      const settings = await getSettings();
      const soundUri = await resolveAlarmSoundUri(settings);
      if (cancelled) return;
      const player = audio.createAudioPlayer(soundUri);
      player.loop = true;
      player.play();
      playerRef.current = player;
    })();

    return () => {
      cancelled = true;
      if (playerRef.current) {
        playerRef.current.pause();
        playerRef.current.remove();
        playerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ringing]);

  // A slow, looping nudge on the chevrons — purely decorative, hints at the
  // drag direction without affecting the gesture itself.
  useEffect(() => {
    if (!ringing) {
      chevronPulse.value = 0;
      return undefined;
    }
    chevronPulse.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 650, easing: Easing.out(Easing.quad) }),
        withTiming(0, { duration: 650, easing: Easing.in(Easing.quad) })
      ),
      -1,
      false
    );
    return undefined;
  }, [ringing, chevronPulse]);

  const dismiss = () => {
    setRinging(null);
    thumbX.value = 0;
  };

  const maxTranslate = Math.max(trackWidth - THUMB_SIZE - TRACK_PADDING * 2, 1);

  const panGesture = Gesture.Pan()
    .onUpdate((e) => {
      thumbX.value = Math.min(Math.max(e.translationX, 0), maxTranslate);
    })
    .onEnd(() => {
      if (thumbX.value > maxTranslate * DISMISS_FRACTION) {
        thumbX.value = withTiming(maxTranslate, { duration: 120 }, (finished) => {
          if (finished) runOnJS(dismiss)();
        });
      } else {
        thumbX.value = withSpring(0);
      }
    });

  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: thumbX.value }],
  }));

  const labelStyle = useAnimatedStyle(() => ({
    opacity: interpolate(thumbX.value, [0, maxTranslate * 0.6], [1, 0], Extrapolation.CLAMP),
  }));

  const chevronStyle = useAnimatedStyle(() => ({
    opacity: interpolate(chevronPulse.value, [0, 1], [0.35, 0.9]),
    transform: [{ translateX: chevronPulse.value * 6 }],
  }));

  if (!ringing) return null;

  return (
    <View style={styles.overlay}>
      <Ionicons name="water" size={64} color="#ffffff" />
      <Text style={styles.title}>Time to drink water</Text>
      <Text style={styles.amount}>~{ringing.amountMl} mL</Text>

      <View style={styles.track} onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}>
        <Animated.View style={[styles.trackLabel, labelStyle]} pointerEvents="none">
          <Text style={styles.trackLabelText}>Slide to stop</Text>
          <Animated.View style={chevronStyle}>
            <Ionicons name="chevron-forward" size={18} color="rgba(255,255,255,0.7)" />
          </Animated.View>
          <Animated.View style={chevronStyle}>
            <Ionicons name="chevron-forward" size={18} color="rgba(255,255,255,0.4)" />
          </Animated.View>
        </Animated.View>

        <GestureDetector gesture={panGesture}>
          <Animated.View style={[styles.thumb, thumbStyle]}>
            <LinearGradient
              colors={COLORS.indicator}
              start={{ x: 0.2, y: 0.2 }}
              end={{ x: 0.8, y: 0.8 }}
              style={styles.thumbFill}
            >
              <Ionicons name="close" size={24} color="#1c1408" />
            </LinearGradient>
          </Animated.View>
        </GestureDetector>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.94)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
    elevation: 1000,
  },
  title: {
    marginTop: 16,
    fontFamily: FONTS.bold,
    fontSize: 20,
    color: '#ffffff',
  },
  amount: {
    fontFamily: FONTS.semiBold,
    fontSize: 16,
    color: 'rgba(255,255,255,0.85)',
  },
  track: {
    marginTop: 48,
    width: '82%',
    maxWidth: 360,
    height: THUMB_SIZE + TRACK_PADDING * 2,
    borderRadius: (THUMB_SIZE + TRACK_PADDING * 2) / 2,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    justifyContent: 'center',
    padding: TRACK_PADDING,
  },
  trackLabel: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  trackLabelText: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: 'rgba(255,255,255,0.75)',
    marginRight: 6,
  },
  thumb: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    overflow: 'hidden',
  },
  thumbFill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
