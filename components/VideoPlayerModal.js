import { useEffect, useRef, useState } from 'react';
import { Image, Modal, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS } from '../constants/theme';

const SEEK_SECONDS = 10;
const DOUBLE_TAP_MS = 300;
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function clamp01(n) {
  return Math.max(0, Math.min(1, n));
}

// Plays in-app (VideoView) rather than handing the signed URL to an
// external app via Linking — that alone removes the obvious "save video"
// surface an external player/browser would offer. nativeControls is
// deliberately off and replaced with the controls below, hand-built: the
// platform's own control chrome (ExoPlayer on Android, AVPlayerViewController
// on iOS) can include its own download/share/cast affordances depending on
// OS version and source type, and building the controls ourselves is the
// only way to be sure none of that ever appears. Combined with
// expo-screen-capture (FLAG_SECURE on Android, screen-recording +
// screenshot block on iOS 11+/13+) while this is open, this is the
// strongest practical protection short of real DRM (Widevine/FairPlay,
// which needs a licensed key service and transcoding pipeline — out of
// scope here) — a sufficiently motivated viewer can still point a second
// camera at the screen regardless of any of this.
export default function VideoPlayerModal({ clip, onClose }) {
  const player = useVideoPlayer(clip?.url ?? null, (p) => {
    p.timeUpdateEventInterval = 0.5;
    p.play();
  });

  const [isPlaying, setIsPlaying] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [dragRatio, setDragRatio] = useState(null); // non-null only while the seek bar is being dragged
  const [speedMenuOpen, setSpeedMenuOpen] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [seekFlash, setSeekFlash] = useState(null); // 'back' | 'forward' | null, brief visual feedback
  const [frameRendered, setFrameRendered] = useState(false);

  const trackWidthRef = useRef(0);
  const dragStartRatioRef = useRef(0);
  const videoWidthRef = useRef(0);
  const lastTapRef = useRef({ time: 0, side: null });
  const singleTapTimeoutRef = useRef(null);
  const seekFlashTimeoutRef = useRef(null);

  useEffect(() => {
    const playingSub = player.addListener('playingChange', ({ isPlaying: playing }) => setIsPlaying(playing));
    const timeSub = player.addListener('timeUpdate', ({ currentTime: t }) => {
      setCurrentTime(t);
      setDuration(player.duration || 0);
    });
    return () => {
      playingSub.remove();
      timeSub.remove();
    };
  }, [player]);

  useEffect(() => {
    if (!clip) return undefined;
    // Imported lazily, same reasoning as every other native-module import in
    // this app: only present once the app has been rebuilt with it included
    // — until then video still plays, just without this block.
    let screenCapture;
    let cancelled = false;
    (async () => {
      try {
        screenCapture = await import('expo-screen-capture');
        if (!cancelled) await screenCapture.preventScreenCaptureAsync();
      } catch {
        screenCapture = null;
      }
    })();
    return () => {
      cancelled = true;
      screenCapture?.allowScreenCaptureAsync().catch(() => {});
    };
  }, [clip]);

  // Reset per-clip UI state (speed, menus) whenever a different clip loads.
  useEffect(() => {
    setSpeed(1);
    setSpeedMenuOpen(false);
    setSeekFlash(null);
    setFrameRendered(false);
  }, [clip?.url]);

  useEffect(() => {
    return () => {
      if (singleTapTimeoutRef.current) clearTimeout(singleTapTimeoutRef.current);
      if (seekFlashTimeoutRef.current) clearTimeout(seekFlashTimeoutRef.current);
    };
  }, []);

  // PanResponder.create() only runs once (it's captured by useRef), so its
  // handlers permanently close over whatever `duration` was on that first
  // render — 0, before any timeUpdate has fired. Reading duration via a ref
  // that's kept in sync (below) instead of the closed-over state value is
  // what makes the release handler actually see the current duration.
  const durationRef = useRef(0);
  useEffect(() => {
    durationRef.current = duration;
  }, [duration]);

  // Same staleness problem applies to `player` itself: useVideoPlayer hands
  // back a new player instance (and releases the old one) whenever the
  // source changes, i.e. every time a different clip is opened. The
  // permanently-closed-over `player` from the first render would then be a
  // released shared object by the time a later onPanResponderRelease fires,
  // throwing "cannot use shared object that was already released". Reading
  // the current player through a ref avoids that.
  const playerRef = useRef(player);
  useEffect(() => {
    playerRef.current = player;
  }, [player]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt) => {
        const width = trackWidthRef.current || 1;
        const startRatio = clamp01(evt.nativeEvent.locationX / width);
        dragStartRatioRef.current = startRatio;
        setDragRatio(startRatio);
      },
      onPanResponderMove: (evt, gestureState) => {
        const width = trackWidthRef.current || 1;
        const ratio = clamp01(dragStartRatioRef.current + gestureState.dx / width);
        setDragRatio(ratio);
      },
      onPanResponderRelease: () => {
        setDragRatio((ratio) => {
          if (ratio != null && durationRef.current > 0) {
            const target = ratio * durationRef.current;
            playerRef.current.currentTime = target;
            setCurrentTime(target);
          }
          return null;
        });
      },
      onPanResponderTerminate: () => setDragRatio(null),
    })
  ).current;

  if (!clip) return null;

  const togglePlay = () => {
    if (player.playing) player.pause();
    else player.play();
  };

  const flashSeek = (direction) => {
    setSeekFlash(direction);
    if (seekFlashTimeoutRef.current) clearTimeout(seekFlashTimeoutRef.current);
    seekFlashTimeoutRef.current = setTimeout(() => setSeekFlash(null), 450);
  };

  const seekBy = (seconds, direction) => {
    player.seekBy(seconds);
    flashSeek(direction);
  };

  // Single tap anywhere toggles play/pause; a second tap on the same side
  // within DOUBLE_TAP_MS instead seeks ±10s — the single-tap action is held
  // back briefly so it can be cancelled if a double-tap follows.
  const handleVideoTap = (side) => {
    const now = Date.now();
    const isDoubleTap = now - lastTapRef.current.time < DOUBLE_TAP_MS && lastTapRef.current.side === side;

    if (isDoubleTap) {
      if (singleTapTimeoutRef.current) {
        clearTimeout(singleTapTimeoutRef.current);
        singleTapTimeoutRef.current = null;
      }
      lastTapRef.current = { time: 0, side: null };
      seekBy(side === 'right' ? SEEK_SECONDS : -SEEK_SECONDS, side === 'right' ? 'forward' : 'back');
      return;
    }

    lastTapRef.current = { time: now, side };
    singleTapTimeoutRef.current = setTimeout(() => {
      togglePlay();
      singleTapTimeoutRef.current = null;
    }, DOUBLE_TAP_MS);
  };

  const selectSpeed = (value) => {
    player.playbackRate = value;
    setSpeed(value);
    setSpeedMenuOpen(false);
  };

  const displayRatio = dragRatio != null ? dragRatio : duration > 0 ? Math.min(1, currentTime / duration) : 0;
  const displayTime = dragRatio != null ? dragRatio * duration : currentTime;

  return (
    <Modal visible transparent={false} animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.closeButton} onPress={onClose} hitSlop={10}>
          <Ionicons name="close" size={24} color="#ffffff" />
        </Pressable>
        <Text style={styles.title} numberOfLines={1}>
          {clip.title}
        </Text>

        <View style={styles.videoWrap} onLayout={(e) => (videoWidthRef.current = e.nativeEvent.layout.width)}>
          <VideoView
            style={styles.video}
            player={player}
            nativeControls={false}
            contentFit="contain"
            onFirstFrameRender={() => setFrameRendered(true)}
          />

          {/* Covers the blank/black player surface with the clip's own
              thumbnail until the first decoded frame actually paints —
              expo-video's VideoView has no posterSource of its own. */}
          {!frameRendered && !!clip.thumbnailUrl && (
            <Image source={{ uri: clip.thumbnailUrl }} style={styles.poster} resizeMode="contain" />
          )}

          <View style={styles.tapZones} pointerEvents="box-none">
            <Pressable style={styles.tapZone} onPress={() => handleVideoTap('left')} />
            <Pressable style={styles.tapZone} onPress={() => handleVideoTap('right')} />
          </View>

          {!isPlaying && dragRatio == null && (
            <View style={styles.playOverlay} pointerEvents="none">
              <Ionicons name="play" size={56} color="rgba(255,255,255,0.9)" />
            </View>
          )}

          {seekFlash && (
            <View
              style={[styles.seekFlash, seekFlash === 'forward' ? styles.seekFlashRight : styles.seekFlashLeft]}
              pointerEvents="none"
            >
              <Ionicons name={seekFlash === 'forward' ? 'play-forward' : 'play-back'} size={28} color="#ffffff" />
              <Text style={styles.seekFlashText}>{SEEK_SECONDS}s</Text>
            </View>
          )}
        </View>

        {speedMenuOpen && (
          <View style={styles.speedMenu}>
            {SPEEDS.map((value) => (
              <Pressable key={value} style={styles.speedOption} onPress={() => selectSpeed(value)}>
                <Text style={[styles.speedOptionText, value === speed && styles.speedOptionTextActive]}>
                  {value}x
                </Text>
              </Pressable>
            ))}
          </View>
        )}

        <View style={styles.controls}>
          <Pressable onPress={togglePlay} hitSlop={10}>
            <Ionicons name={isPlaying ? 'pause' : 'play'} size={22} color="#ffffff" />
          </Pressable>
          <Text style={styles.timeText}>{formatTime(displayTime)}</Text>
          <View
            style={styles.track}
            onLayout={(e) => {
              trackWidthRef.current = e.nativeEvent.layout.width;
            }}
            {...panResponder.panHandlers}
          >
            <View style={styles.trackBg} />
            <View style={[styles.trackFill, { width: `${displayRatio * 100}%` }]} />
            <View style={[styles.trackThumb, { left: `${displayRatio * 100}%` }]} />
          </View>
          <Text style={styles.timeText}>{formatTime(duration)}</Text>
          <Pressable style={styles.speedButton} onPress={() => setSpeedMenuOpen((v) => !v)} hitSlop={8}>
            <Text style={styles.speedButtonText}>{speed}x</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000000',
    justifyContent: 'center',
  },
  closeButton: {
    position: 'absolute',
    top: 50,
    left: 16,
    zIndex: 1,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    position: 'absolute',
    top: 58,
    left: 60,
    right: 16,
    zIndex: 1,
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: '#ffffff',
  },
  videoWrap: {
    flex: 1,
    justifyContent: 'center',
  },
  video: {
    width: '100%',
    height: '100%',
  },
  poster: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#000000',
  },
  tapZones: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: 'row',
  },
  tapZone: {
    flex: 1,
  },
  playOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  seekFlash: {
    position: 'absolute',
    top: '50%',
    marginTop: -30,
    alignItems: 'center',
    gap: 4,
  },
  seekFlashLeft: {
    left: '18%',
  },
  seekFlashRight: {
    right: '18%',
  },
  seekFlashText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: '#ffffff',
  },
  speedMenu: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    paddingBottom: 10,
  },
  speedOption: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  speedOptionText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: 'rgba(255,255,255,0.7)',
  },
  speedOptionTextActive: {
    color: COLORS.textAccent,
    fontFamily: FONTS.bold,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 14,
    paddingBottom: 28,
    backgroundColor: '#000000',
  },
  timeText: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: 'rgba(255,255,255,0.8)',
    minWidth: 34,
  },
  track: {
    flex: 1,
    height: 24,
    justifyContent: 'center',
  },
  trackBg: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.25)',
  },
  trackFill: {
    position: 'absolute',
    left: 0,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.textAccent,
  },
  trackThumb: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: COLORS.textAccent,
    marginLeft: -7,
  },
  speedButton: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  speedButtonText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: '#ffffff',
  },
});
