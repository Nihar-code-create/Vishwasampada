import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Ionicons } from '@expo/vector-icons';
import { FONTS } from '../constants/theme';
import { getSettings, resolveAlarmSoundUri } from '../lib/waterReminders';

const DISMISS_THRESHOLD = 120;

// Mounted once at the app root (next to StreakCelebration, same
// plain-absolute-overlay + high zIndex approach rather than a native
// Modal — consistent with that component, and avoids the "second stacked
// Modal" touch-delivery issue this codebase has already hit elsewhere).
// Listens for a scheduled water-reminder notification (foreground, or the
// user tapping it) and shows a full-screen "alarm" with a looping sound
// until swiped away. See lib/waterReminders.js for the scheduling side.
export default function WaterAlarmModal() {
  const [ringing, setRinging] = useState(null); // { amountMl } | null
  const playerRef = useRef(null);
  const translateY = useSharedValue(0);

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
    translateY.value = 0;
    let cancelled = false;

    (async () => {
      let audio;
      try {
        audio = await import('expo-audio');
      } catch {
        return;
      }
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

  const dismiss = () => setRinging(null);

  const panGesture = Gesture.Pan()
    .onUpdate((e) => {
      translateY.value = e.translationY;
    })
    .onEnd((e) => {
      if (Math.abs(e.translationY) > DISMISS_THRESHOLD) {
        runOnJS(dismiss)();
      } else {
        translateY.value = withSpring(0);
      }
    });

  const cardStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
    opacity: 1 - Math.min(Math.abs(translateY.value) / 400, 0.6),
  }));

  if (!ringing) return null;

  return (
    <View style={styles.overlay}>
      <GestureDetector gesture={panGesture}>
        <Animated.View style={[styles.card, cardStyle]}>
          <Ionicons name="water" size={64} color="#ffffff" />
          <Text style={styles.title}>Time to drink water</Text>
          <Text style={styles.amount}>~{ringing.amountMl} mL</Text>
          <Text style={styles.hint}>Swipe to dismiss</Text>
        </Animated.View>
      </GestureDetector>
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
  card: {
    alignItems: 'center',
    gap: 8,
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
  hint: {
    marginTop: 24,
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: 'rgba(255,255,255,0.5)',
  },
});
