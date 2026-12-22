import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Pdf from 'react-native-pdf';
import { Ionicons } from '@expo/vector-icons';
import CircularProgress from './CircularProgress';
import { COLORS, FONTS } from '../constants/theme';
import { clearCachedFile, downloadWithProgress, isCachedLocally } from '../lib/mediaCache';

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
  const [source, setSource] = useState(null);
  const [progress, setProgress] = useState(0);
  const [retryToken, setRetryToken] = useState(0);
  const hasRetried = useRef(false);

  // Keyed by the book's own (stable) id rather than `book.url` — that url
  // is a short-lived signed S3 link that openBook() re-mints on every
  // read, so caching by it would miss every single time.
  //
  // Always resolves to a local file before handing anything to <Pdf> —
  // letting react-native-pdf fetch the remote url itself (its own `cache:
  // true`) meant two independent downloads of the same file running at
  // once (ours for next time, its for right now), which only made the
  // real wait longer. isCachedLocally is a plain disk check (no network)
  // that resolves almost instantly for a book opened before; otherwise
  // downloadWithProgress does the one and only download, reporting real
  // byte progress instead of react-native-pdf's own indeterminate spinner.
  // Closing mid-download cancels it (see cleanup) rather than leaving an
  // orphaned transfer; reopening the same book while it's still in flight
  // reattaches to that same download instead of starting a second writer
  // at the same destination path, which is what was corrupting the cache.
  useEffect(() => {
    hasRetried.current = false;
  }, [book?.id, book?.url]);

  useEffect(() => {
    if (!book) {
      setSource(null);
      setError('');
      setProgress(0);
      return undefined;
    }
    let cancelled = false;
    let cancelDownload = null;
    setError('');
    setSource(null);
    setProgress(0);
    (async () => {
      const localUri = await isCachedLocally({ category: 'books', id: book.id, remoteUrl: book.url });
      if (cancelled) return;
      if (localUri) {
        setSource({ uri: localUri });
        return;
      }
      const { promise, cancel } = downloadWithProgress({
        category: 'books',
        id: book.id,
        remoteUrl: book.url,
        onProgress: (fraction) => {
          if (!cancelled) setProgress(fraction);
        },
      });
      cancelDownload = cancel;
      const uri = await promise;
      if (cancelled || !uri) return;
      setSource({ uri });
    })();
    return () => {
      cancelled = true;
      cancelDownload?.();
    };
  }, [book?.id, book?.url, retryToken]);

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

        {source ? (
          <Pdf
            source={source}
            style={styles.pdf}
            trustAllCerts={false}
            onError={(err) => {
              // A cached local copy can go bad (left over from before this
              // cache started cleaning up failed downloads after itself) —
              // self-heal once by dropping it and re-downloading, instead
              // of leaving the user stuck on a permanent "corrupted file"
              // error for a book that used to open fine.
              if (!hasRetried.current) {
                hasRetried.current = true;
                clearCachedFile({ category: 'books', id: book.id, remoteUrl: book.url }).then(() => {
                  setSource(null);
                  setRetryToken((t) => t + 1);
                });
                return;
              }
              setError(err?.message || 'Could not open this PDF.');
            }}
          />
        ) : (
          !error && (
            <View style={styles.progressWrap}>
              <CircularProgress progress={progress ?? 0} size={44} strokeWidth={3.5} color={COLORS.textAccent} />
              <Text style={styles.progressText}>
                {progress != null ? `${Math.round(progress * 100)}%` : 'Loading…'}
              </Text>
            </View>
          )
        )}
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
  progressWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  progressText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: '#ffffff',
  },
  errorWrap: {
    padding: 16,
  },
  errorText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.grey100,
    textAlign: 'center',
  },
});
