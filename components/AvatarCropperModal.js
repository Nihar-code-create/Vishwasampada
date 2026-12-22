import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS } from '../constants/theme';

const MAX_SCALE = 4;
const VIEWPORT_MAX = 320;

// Lets the user drag to reposition and pinch to zoom a picked photo inside
// a fixed square frame, then crops exactly what's inside that frame —
// same pinch/pan gesture shape as ImageViewerModal, but here the final
// transform is read back to compute a real crop instead of just being a
// viewer.
export default function AvatarCropperModal({ visible, uri, onCancel, onCropped }) {
  const { width: windowWidth } = useWindowDimensions();
  const viewport = Math.min(windowWidth - 64, VIEWPORT_MAX);

  const [imageSize, setImageSize] = useState(null); // { width, height } of the source photo
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');

  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedTranslateX = useSharedValue(0);
  const savedTranslateY = useSharedValue(0);

  useEffect(() => {
    if (!visible || !uri) {
      setImageSize(null);
      return;
    }
    setError('');
    scale.value = 1;
    savedScale.value = 1;
    translateX.value = 0;
    translateY.value = 0;
    savedTranslateX.value = 0;
    savedTranslateY.value = 0;
    Image.getSize(
      uri,
      (width, height) => setImageSize({ width, height }),
      () => setError('Could not read that photo. Please try another.')
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, uri]);

  // baseScale makes the image cover the square viewport at scale === 1,
  // same idea as resizeMode="cover" — the shorter side exactly fills it.
  const baseScale = imageSize ? viewport / Math.min(imageSize.width, imageSize.height) : 1;
  const baseWidth = imageSize ? imageSize.width * baseScale : viewport;
  const baseHeight = imageSize ? imageSize.height * baseScale : viewport;

  const clamp = (value, limit) => {
    'worklet';
    return Math.max(-limit, Math.min(limit, value));
  };

  const imageStyle = useAnimatedStyle(() => {
    const width = baseWidth * scale.value;
    const height = baseHeight * scale.value;
    return {
      width,
      height,
      left: (viewport - width) / 2 + translateX.value,
      top: (viewport - height) / 2 + translateY.value,
    };
  });

  // All hooks above must run every render regardless of `visible` — this
  // early return has to come after every one of them, or toggling
  // `visible` changes the hook count between renders (React error:
  // "Rendered more hooks than during the previous render").
  if (!visible) return null;

  const pinchGesture = Gesture.Pinch()
    .onUpdate((e) => {
      scale.value = Math.max(1, Math.min(savedScale.value * e.scale, MAX_SCALE));
      const maxX = Math.max(0, (baseWidth * scale.value - viewport) / 2);
      const maxY = Math.max(0, (baseHeight * scale.value - viewport) / 2);
      translateX.value = clamp(translateX.value, maxX);
      translateY.value = clamp(translateY.value, maxY);
    })
    .onEnd(() => {
      savedScale.value = scale.value;
      savedTranslateX.value = translateX.value;
      savedTranslateY.value = translateY.value;
    });

  const panGesture = Gesture.Pan()
    .onUpdate((e) => {
      const maxX = Math.max(0, (baseWidth * scale.value - viewport) / 2);
      const maxY = Math.max(0, (baseHeight * scale.value - viewport) / 2);
      translateX.value = clamp(savedTranslateX.value + e.translationX, maxX);
      translateY.value = clamp(savedTranslateY.value + e.translationY, maxY);
    })
    .onEnd(() => {
      savedTranslateX.value = translateX.value;
      savedTranslateY.value = translateY.value;
    });

  const gesture = Gesture.Simultaneous(pinchGesture, panGesture);

  const handleUsePhoto = async () => {
    if (!imageSize) return;
    setProcessing(true);
    setError('');
    try {
      const displayScale = baseScale * scale.value;
      const displayWidth = baseWidth * scale.value;
      const displayHeight = baseHeight * scale.value;
      const imgLeftOnScreen = (viewport - displayWidth) / 2 + translateX.value;
      const imgTopOnScreen = (viewport - displayHeight) / 2 + translateY.value;

      // Distance from the image's own top-left corner to the crop frame's
      // top-left corner, in original-photo pixels.
      const originX = Math.max(0, -imgLeftOnScreen / displayScale);
      const originY = Math.max(0, -imgTopOnScreen / displayScale);
      const size = Math.min(viewport / displayScale, imageSize.width - originX, imageSize.height - originY);

      let ImageManipulator;
      try {
        ({ ImageManipulator } = await import('expo-image-manipulator'));
      } catch {
        setProcessing(false);
        setError('Photo upload needs an app update. Please try again after the app is updated.');
        return;
      }
      const rendered = await ImageManipulator.manipulate(uri)
        .crop({ originX, originY, width: size, height: size })
        .renderAsync();
      const saved = await rendered.saveAsync();
      setProcessing(false);
      onCropped(saved.uri);
    } catch {
      setProcessing(false);
      setError('Could not crop that photo. Please try again.');
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
      {/* RN's Modal mounts its content on a separate native surface that
          the app-level GestureHandlerRootView (in App.js) doesn't cover,
          so the GestureDetector below needs its own root here or pan/pinch
          never register inside this modal. */}
      <GestureHandlerRootView style={styles.root}>
        <Text style={styles.title}>Adjust your picture</Text>
        <Text style={styles.hint}>Drag to reposition, pinch to zoom</Text>

        <View style={[styles.viewport, { width: viewport, height: viewport }]}>
          {!imageSize && !error && <ActivityIndicator color="#ffffff" />}
          {imageSize && (
            <GestureDetector gesture={gesture}>
              <Animated.View style={[styles.imageWrap, imageStyle]}>
                <Image source={{ uri }} style={styles.image} />
              </Animated.View>
            </GestureDetector>
          )}
        </View>

        {!!error && <Text style={styles.error}>{error}</Text>}

        <View style={styles.actions}>
          <Pressable style={styles.cancelButton} onPress={onCancel} disabled={processing}>
            <Text style={styles.cancelButtonText}>Cancel</Text>
          </Pressable>
          <Pressable
            style={[styles.confirmButton, styles.actionFlex]}
            onPress={handleUsePhoto}
            disabled={processing || !imageSize}
          >
            {processing ? (
              <ActivityIndicator color="#1c1408" />
            ) : (
              <>
                <Ionicons name="checkmark" size={18} color="#1c1408" />
                <Text style={styles.confirmButtonText}>Use Photo</Text>
              </>
            )}
          </Pressable>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.94)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 8,
  },
  title: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    color: '#ffffff',
  },
  hint: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: 'rgba(255,255,255,0.6)',
    marginBottom: 12,
  },
  viewport: {
    overflow: 'hidden',
    borderRadius: 16,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.85)',
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageWrap: {
    position: 'absolute',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  error: {
    marginTop: 12,
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: COLORS.grey100,
    textAlign: 'center',
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 24,
    width: '100%',
    maxWidth: 320,
  },
  actionFlex: {
    flex: 1,
  },
  cancelButton: {
    flex: 1,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  cancelButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#ffffff',
  },
  confirmButton: {
    flexDirection: 'row',
    gap: 6,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    backgroundColor: '#f3d98b',
  },
  confirmButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#1c1408',
  },
});
