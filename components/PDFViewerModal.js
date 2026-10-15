import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Pdf from 'react-native-pdf';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS } from '../constants/theme';

// Renders the PDF in-app (react-native-pdf, native rendering) instead of
// handing the signed URL to Linking.openURL — an external browser/PDF
// viewer downloads the file straight to the device's own Downloads folder
// with an explicit Share/Download button in its UI, which is exactly the
// "pay once, forward to everyone" path this closes off. react-native-pdf
// exposes no download/share affordance of its own — it's a pure rendering
// surface. Combined with expo-screen-capture (FLAG_SECURE on Android,
// screen-recording + screenshot block on iOS 11+/13+) while this is open,
// this is the strongest practical protection short of real DRM — a
// sufficiently motivated reader can still photograph the screen page by
// page regardless of any of this.
export default function PDFViewerModal({ book, onClose }) {
  const [error, setError] = useState('');

  useEffect(() => {
    if (!book) return undefined;
    // Imported lazily, same reasoning as every other native-module import
    // in this app: only present once the app has been rebuilt with it
    // included — until then the PDF still opens, just without this block.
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
  }, [book]);

  useEffect(() => {
    setError('');
  }, [book?.url]);

  if (!book) return null;

  return (
    <Modal visible transparent={false} animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <View style={styles.header}>
          <Pressable style={styles.closeButton} onPress={onClose} hitSlop={10}>
            <Ionicons name="close" size={22} color="#ffffff" />
          </Pressable>
          <Text style={styles.title} numberOfLines={1}>
            {book.title}
          </Text>
        </View>

        {!!error && (
          <View style={styles.errorWrap}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        <Pdf
          source={{ uri: book.url, cache: true }}
          style={styles.pdf}
          trustAllCerts={false}
          renderActivityIndicator={() => <ActivityIndicator color={COLORS.textAccent} size="large" />}
          onError={(err) => setError(err?.message || 'Could not open this PDF.')}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#1a1710',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingTop: 50,
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  title: {
    flex: 1,
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: '#ffffff',
  },
  pdf: {
    flex: 1,
    width: '100%',
    backgroundColor: '#1a1710',
  },
  errorWrap: {
    padding: 16,
  },
  errorText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#f87171',
    textAlign: 'center',
  },
});
