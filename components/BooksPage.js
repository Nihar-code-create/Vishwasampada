import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import SignInPrompt from './SignInPrompt';
import BookUploadDialog from './BookUploadDialog';
import BookEditDialog from './BookEditDialog';
import BookDetailDialog from './BookDetailDialog';
import PDFViewerModal from './PDFViewerModal';
import FadingCoverImage from './FadingCoverImage';
import { COLORS, FONTS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';
import {
  createBookOrder,
  deleteBook,
  fetchBooks,
  openBook as openBookApi,
  verifyBookPurchase,
} from '../lib/books';

const CONTENT_MAX_WIDTH = 640;
const CONTENT_HORIZONTAL_PADDING = 48;
const COLUMNS = 3;
const GAP = 12;

export default function BooksPage() {
  const { user, isAdmin } = useAuth();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, CONTENT_MAX_WIDTH) - CONTENT_HORIZONTAL_PADDING;
  const tileSize = Math.floor((contentWidth - GAP * (COLUMNS - 1)) / COLUMNS);

  const [books, setBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [openingId, setOpeningId] = useState(null);
  const [viewingBook, setViewingBook] = useState(null);
  const [editingBook, setEditingBook] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    fetchBooks().then(({ books: list, error: loadError }) => {
      if (cancelled) return;
      setBooks(list);
      setError(loadError ? loadError.message || 'Could not load books.' : '');
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [user]);

  if (!user) {
    return <SignInPrompt message="Sign in to read e-books." />;
  }

  const selectedBook = books.find((b) => b.id === selectedId) ?? null;

  const handleRead = async (book) => {
    setError('');
    setOpeningId(book.id);
    const { url, error: openError } = await openBookApi(book.id);
    setOpeningId(null);

    if (openError) {
      setError(openError.message || 'Could not open this book.');
      return;
    }

    // The server only records a first-time read/purchase (ON CONFLICT DO
    // NOTHING), so only bump the local count the same way — on the
    // transition from no access to access, not on every re-open.
    if (!book.hasAccess) {
      setBooks((prev) =>
        prev.map((b) => (b.id === book.id ? { ...b, hasAccess: true, accessCount: b.accessCount + 1 } : b))
      );
    }

    // Closes the detail dialog before opening the viewer rather than
    // stacking both open at once — PDFViewerModal is its own separate
    // Modal, and two independently-open RN Modals don't reliably
    // layer/receive touches on Android (same reasoning as VideosPage).
    setSelectedId(null);
    setViewingBook({ ...book, url });
  };

  const handleBuy = async (book) => {
    setError('');
    setOpeningId(book.id);

    const { order, error: orderError } = await createBookOrder(book.id);
    if (orderError) {
      setOpeningId(null);
      Alert.alert('Payment unavailable', orderError.message || 'Could not start payment.');
      return;
    }

    // Imported lazily, same reasoning as the document/image pickers: this
    // native module only exists once the app has been rebuilt with it
    // included, and a top-level import would crash older builds.
    let RazorpayCheckout;
    try {
      RazorpayCheckout = (await import('react-native-razorpay')).default;
    } catch {
      setOpeningId(null);
      Alert.alert('Update needed', 'Payments need an app update. Please try again after the app is updated.');
      return;
    }

    let payment;
    try {
      payment = await RazorpayCheckout.open({
        key: order.keyId,
        order_id: order.orderId,
        amount: order.amount,
        currency: order.currency,
        name: 'Vishwasampada',
        description: book.title,
        prefill: { email: user?.email },
      });
    } catch (razorpayError) {
      setOpeningId(null);
      // Logged in full since react-native-razorpay's rejection often carries
      // far more detail (code, reason, source, step) than the description
      // alone — needed to tell "user cancelled" apart from a real SDK/config
      // failure when the description itself comes back empty.
      console.error('Razorpay checkout failed:', JSON.stringify(razorpayError));
      // Razorpay rejects the promise both on a real failure and on the user
      // simply dismissing the checkout sheet — only the former is worth an
      // alert, so a cancel-flavored message is treated as silent.
      const description = razorpayError?.description || razorpayError?.error?.description || '';
      if (!/cancel/i.test(description)) {
        const code = razorpayError?.code ?? razorpayError?.error?.code;
        const detail = description || (code != null ? `Error code ${code}` : 'The payment did not go through.');
        Alert.alert('Payment failed', detail);
      }
      return;
    }

    const { error: verifyError } = await verifyBookPurchase(book.id, {
      razorpayOrderId: payment.razorpay_order_id,
      razorpayPaymentId: payment.razorpay_payment_id,
      razorpaySignature: payment.razorpay_signature,
    });
    setOpeningId(null);

    if (verifyError) {
      setError(verifyError.message || 'Could not verify the payment.');
      return;
    }

    setBooks((prev) =>
      prev.map((b) => (b.id === book.id ? { ...b, hasAccess: true, accessCount: b.accessCount + 1 } : b))
    );
    handleRead({ ...book, hasAccess: true });
  };

  const handleEditBook = (book) => {
    setSelectedId(null);
    setEditingBook(book);
  };

  const handleBookSaved = (updated) => {
    setBooks((prev) => prev.map((b) => (b.id === updated.id ? { ...b, ...updated } : b)));
  };

  const handleDeleteBook = async (book) => {
    setDeleting(true);
    const { error: deleteError } = await deleteBook(book.id);
    setDeleting(false);
    if (deleteError) {
      setError(deleteError.message || 'Could not delete this book.');
      return;
    }
    setBooks((prev) => prev.filter((b) => b.id !== book.id));
    setSelectedId(null);
  };

  return (
    <View style={styles.container}>
      {isAdmin && (
        <Pressable style={styles.uploadButton} onPress={() => setUploadOpen(true)}>
          <Ionicons name="cloud-upload-outline" size={18} color={COLORS.textOnDark} />
          <Text style={styles.uploadButtonText}>Upload a Book</Text>
        </Pressable>
      )}

      {!!error && <Text style={styles.error}>{error}</Text>}

      {loading && <ActivityIndicator style={styles.loading} color={COLORS.textAccent} />}

      {!loading && books.length === 0 && (
        <GlassSurface radius={22} intensity={45} contentStyle={styles.emptyCard}>
          <Text style={styles.empty}>No books yet — check back soon.</Text>
        </GlassSurface>
      )}

      {!loading && books.length > 0 && (
        <View style={styles.grid}>
          {/* Bought books float to the top — a stable sort so everything
              else keeps its existing (newest-first) order underneath. */}
          {[...books]
            .sort((a, b) => (b.hasAccess && !b.isFree ? 1 : 0) - (a.hasAccess && !a.isFree ? 1 : 0))
            .map((book) => (
            <Pressable key={book.id} style={{ width: tileSize }} onPress={() => setSelectedId(book.id)}>
              <GlassSurface radius={14} intensity={45} contentStyle={styles.tileContent} style={[styles.tile, { height: tileSize }]}>
                <FadingCoverImage uri={book.coverUrl} style={styles.cover} imageStyle={styles.coverImage} />
              </GlassSurface>
              <Text style={styles.bookTitle} numberOfLines={2}>
                {book.title}
              </Text>
              {!book.isFree && book.hasAccess ? (
                <View style={styles.priceRow}>
                  <Text style={styles.priceStrike}>₹{book.price}</Text>
                  <Text style={styles.paidBadge}>Paid</Text>
                </View>
              ) : (
                <Text style={styles.bookPrice}>{book.isFree ? 'Free' : `₹${book.price}`}</Text>
              )}
            </Pressable>
          ))}
        </View>
      )}

      <BookUploadDialog
        visible={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={(book) => setBooks((prev) => [book, ...prev])}
      />

      <BookDetailDialog
        book={selectedBook}
        isAdmin={isAdmin}
        opening={!!selectedBook && openingId === selectedBook.id}
        deleting={deleting}
        onClose={() => setSelectedId(null)}
        onRead={handleRead}
        onBuy={handleBuy}
        onEdit={handleEditBook}
        onDelete={handleDeleteBook}
      />

      <BookEditDialog
        visible={!!editingBook}
        book={editingBook}
        onClose={() => setEditingBook(null)}
        onSaved={handleBookSaved}
      />

      <PDFViewerModal book={viewingBook} onClose={() => setViewingBook(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
  },
  uploadButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 46,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: COLORS.glassBorder,
    borderStyle: 'dashed',
  },
  uploadButtonText: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: COLORS.textOnDark,
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#f87171',
  },
  loading: {
    marginTop: 20,
  },
  emptyCard: {
    paddingVertical: 24,
  },
  empty: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: 'rgba(0,0,0,0.5)',
    textAlign: 'center',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GAP,
  },
  tile: {
    marginBottom: 6,
  },
  tileContent: {
    flex: 1,
    padding: 0,
  },
  cover: {
    flex: 1,
    borderRadius: 14,
  },
  coverImage: {
    borderRadius: 14,
  },
  bookTitle: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: COLORS.textOnDark,
  },
  bookPrice: {
    marginTop: 2,
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: COLORS.textAccent,
  },
  priceRow: {
    marginTop: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexWrap: 'wrap',
  },
  priceStrike: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: 'rgba(0,0,0,0.4)',
    textDecorationLine: 'line-through',
  },
  paidBadge: {
    fontFamily: FONTS.bold,
    fontSize: 10,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    color: '#16a34a',
  },
});
