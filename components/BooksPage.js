import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import AuthModal from './AuthModal';
import BookUploadDialog from './BookUploadDialog';
import BookEditDialog from './BookEditDialog';
import BookDetailDialog from './BookDetailDialog';
import MediaCategoryRow from './MediaCategoryRow';
import BundleShelf from './BundleShelf';
import ManageCategoriesDialog from './ManageCategoriesDialog';
import PDFViewerModal from './PDFViewerModal';
import FadingCoverImage from './FadingCoverImage';
import { COLORS, FONTS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';
import { downloadBookToDevice } from '../lib/bookDownloads';
import { runPlayPurchase } from '../lib/playBilling';
import {
  createBookDownloadPlayOrder,
  createBookPlayOrder,
  deleteBook,
  downloadBook as downloadBookApi,
  fetchBooks,
  fetchPublicBooks,
  openBook as openBookApi,
  renameBookCategory,
  verifyBookDownloadPlayPurchase,
  verifyBookPlayPurchase,
} from '../lib/books';

const CONTENT_MAX_WIDTH = 640;
const CONTENT_HORIZONTAL_PADDING = 48;
const COLUMNS = 3;
const GAP = 12;
const NEW_BOOKS_KEY = '__new__';

function matchesQuery(book, query) {
  if (!query) return true;
  const q = query.toLowerCase();
  return book.title.toLowerCase().includes(q) || (book.description || '').toLowerCase().includes(q);
}

function byNewest(a, b) {
  return new Date(b.createdAt) - new Date(a.createdAt);
}

// One static grid tile — used by the "See All" page and by search results.
// No drag/reorder here: both those views are always sorted newest-first,
// so a manual order wouldn't have anywhere to persist to.
function BookGridTile({ book, tileSize, onPress }) {
  return (
    <Pressable style={[styles.gridTileWrap, { width: tileSize }]} onPress={onPress}>
      <GlassSurface radius={14} intensity={45} contentStyle={styles.tileContent} style={[styles.tile, { height: tileSize }]}>
        <FadingCoverImage
          uri={book.coverUrl}
          cacheCategory="book-covers"
          cacheId={book.id}
          style={styles.cover}
          imageStyle={styles.coverImage}
        />
      </GlassSurface>
      <Text style={styles.bookTitle} numberOfLines={2}>
        {book.title}
      </Text>
      <Text style={styles.bookPrice}>{book.isFree || book.freeForMod ? 'Free' : `₹${book.price}`}</Text>
    </Pressable>
  );
}

// autoOpenBookId/onAutoOpenHandled: a shared book link opened while the app
// was already installed (see lib/share.js + web/public/share.html, the
// Netlify-hosted landing page) lands here via App.js's Linking listener,
// same "autoOpenKey" pattern VideosPage uses for a shared video link.
// Setting selectedId works even before `books` has loaded or the user has
// signed in — selectedBook below just resolves to null until both are
// true, at which point this book's detail opens on its own.
export default function BooksPage({ autoOpenBookId, onAutoOpenHandled, onExitReader }) {
  const { user, isAdmin } = useAuth();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, CONTENT_MAX_WIDTH) - CONTENT_HORIZONTAL_PADDING;
  const tileSize = Math.floor((contentWidth - GAP * (COLUMNS - 1)) / COLUMNS);

  const [books, setBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [manageCategoriesOpen, setManageCategoriesOpen] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [openingId, setOpeningId] = useState(null);
  const [downloadingId, setDownloadingId] = useState(null);
  const [viewingBook, setViewingBook] = useState(null);
  const [editingBook, setEditingBook] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);

  // Browsing state: either the row-based overview, or "See All" for one
  // category (NEW_BOOKS_KEY is the synthetic "New Books" category). Each
  // has its own search box.
  const [activeCategory, setActiveCategory] = useState(null);
  const [browseQuery, setBrowseQuery] = useState('');
  const [categoryQuery, setCategoryQuery] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    (user ? fetchBooks() : fetchPublicBooks()).then(({ books: list, error: loadError }) => {
      if (cancelled) return;
      setBooks(list);
      setError(loadError ? loadError.message || 'Could not load books.' : '');
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    if (!autoOpenBookId) return;
    setSelectedId(autoOpenBookId);
    onAutoOpenHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpenBookId]);

  const newBooks = useMemo(() => [...books].sort(byNewest), [books]);
  const categories = useMemo(
    () => [...new Set(books.map((b) => b.category || 'Uncategorized'))].sort(),
    [books]
  );
  const booksByCategory = useMemo(() => {
    const map = {};
    for (const cat of categories) {
      map[cat] = books.filter((b) => (b.category || 'Uncategorized') === cat).sort(byNewest);
    }
    return map;
  }, [books, categories]);

  const selectedBook = books.find((b) => b.id === selectedId) ?? null;

  const handleRead = async (book) => {
    if (!user) {
      setAuthOpen(true);
      return;
    }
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

  // Buying a book now goes through Google Play's billing system rather
  // than Razorpay, which Play's payments policy requires for digital
  // content bought inside the app. A book is a permanent unlock, so the
  // purchase is acknowledged rather than consumed (consumable: false).
  const handleBuy = async (book) => {
    if (!user) {
      setAuthOpen(true);
      return;
    }
    setError('');
    setOpeningId(book.id);

    const { cancelled, error: purchaseError } = await runPlayPurchase({
      startOrder: () => createBookPlayOrder(book.id),
      verify: (payload) => verifyBookPlayPurchase(book.id, payload),
    });
    setOpeningId(null);

    // The user backed out of the Play sheet — not something to alert over.
    if (cancelled) return;
    if (purchaseError) {
      setError(purchaseError.message || 'Could not complete the payment.');
      return;
    }

    setBooks((prev) =>
      prev.map((b) => (b.id === book.id ? { ...b, hasAccess: true, accessCount: b.accessCount + 1, giftPrice: null } : b))
    );
    handleRead({ ...book, hasAccess: true });
  };

  // Fetches the raw-PDF signed URL and saves it straight onto the device
  // (rather than the in-app viewer, or handing the URL to the browser) —
  // the whole point of having paid the download price.
  const handleDownload = async (book) => {
    if (!user) {
      setAuthOpen(true);
      return;
    }
    setError('');
    setDownloadingId(book.id);
    const { url, error: downloadError } = await downloadBookApi(book.id);
    if (downloadError) {
      setDownloadingId(null);
      setError(downloadError.message || 'Could not download this book.');
      return;
    }

    const { savedTo, error: saveError } = await downloadBookToDevice(url, book.title);
    setDownloadingId(null);

    if (saveError) {
      Alert.alert('Download failed', saveError.message || 'Could not save this book to your device.');
      return;
    }
    if (savedTo === 'downloads') {
      Alert.alert('Downloaded', `"${book.title}" was saved to your Downloads folder.`);
    }
  };

  const handleBuyDownload = async (book) => {
    if (!user) {
      setAuthOpen(true);
      return;
    }
    setError('');
    setDownloadingId(book.id);

    const { cancelled, error: purchaseError } = await runPlayPurchase({
      startOrder: () => createBookDownloadPlayOrder(book.id),
      verify: (payload) => verifyBookDownloadPlayPurchase(book.id, payload),
    });

    if (cancelled) {
      setDownloadingId(null);
      return;
    }
    if (purchaseError) {
      setDownloadingId(null);
      setError(purchaseError.message || 'Could not complete the payment.');
      return;
    }

    setBooks((prev) => prev.map((b) => (b.id === book.id ? { ...b, hasDownloadAccess: true, giftDownloadPrice: null } : b)));
    handleDownload({ ...book, hasDownloadAccess: true });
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

  const openCategory = (key) => {
    setCategoryQuery('');
    setActiveCategory(key);
  };

  const backToBrowse = () => {
    setActiveCategory(null);
  };

  // Mirrors what the server did: every book that had `from` now has `to`
  // (a rename), merging into `to`'s existing books if that category was
  // already in use — updating locally avoids a full refetch.
  const handleRenameCategory = async (from, to) => {
    const { error: renameError } = await renameBookCategory(from, to);
    if (!renameError) {
      setBooks((prev) => prev.map((b) => ((b.category || 'Uncategorized') === from ? { ...b, category: to } : b)));
      if (activeCategory === from) setActiveCategory(to);
    }
    return { error: renameError };
  };

  const searchResults = browseQuery.trim() ? books.filter((b) => matchesQuery(b, browseQuery)).sort(byNewest) : null;

  const categoryList =
    activeCategory === NEW_BOOKS_KEY ? newBooks : activeCategory ? booksByCategory[activeCategory] || [] : [];
  const categoryTitle = activeCategory === NEW_BOOKS_KEY ? 'New Books' : activeCategory;
  const categoryFiltered = categoryList.filter((b) => matchesQuery(b, categoryQuery));

  return (
    <View style={styles.container}>
      {isAdmin && !activeCategory && (
        <View style={styles.adminRow}>
          <Pressable style={[styles.uploadButton, styles.adminRowFlex]} onPress={() => setUploadOpen(true)}>
            <Ionicons name="cloud-upload-outline" size={18} color={COLORS.textOnDark} />
            <Text style={styles.uploadButtonText}>Upload a Book</Text>
          </Pressable>
          <Pressable style={styles.categoriesButton} onPress={() => setManageCategoriesOpen(true)} hitSlop={8}>
            <Ionicons name="pricetags-outline" size={20} color={COLORS.textOnDark} />
          </Pressable>
        </View>
      )}

      {activeCategory ? (
        <View style={styles.categoryHeader}>
          <Pressable style={styles.backButton} onPress={backToBrowse} hitSlop={10}>
            <Ionicons name="chevron-back" size={20} color={COLORS.textOnDark} />
          </Pressable>
          <Text style={styles.categoryHeaderTitle}>{categoryTitle}</Text>
        </View>
      ) : null}

      <View style={styles.searchWrap}>
        <Ionicons name="search-outline" size={16} color="rgba(255,255,255,0.6)" style={styles.searchIcon} />
        <TextInput
          style={styles.searchInput}
          placeholder={activeCategory ? `Search ${categoryTitle}...` : 'Search all books...'}
          placeholderTextColor="rgba(255,255,255,0.5)"
          value={activeCategory ? categoryQuery : browseQuery}
          onChangeText={activeCategory ? setCategoryQuery : setBrowseQuery}
          autoCapitalize="none"
        />
      </View>

      {!!error && <Text style={styles.error}>{error}</Text>}

      {loading && <ActivityIndicator style={styles.loading} color={COLORS.grey300} />}

      {!loading && activeCategory && (
        <ScrollView showsVerticalScrollIndicator={false}>
          {categoryFiltered.length === 0 ? (
            <GlassSurface radius={22} intensity={45} contentStyle={styles.emptyCard}>
              <Text style={styles.empty}>No books match.</Text>
            </GlassSurface>
          ) : (
            <View style={styles.grid}>
              {categoryFiltered.map((book) => (
                <BookGridTile key={book.id} book={book} tileSize={tileSize} onPress={() => setSelectedId(book.id)} />
              ))}
            </View>
          )}
        </ScrollView>
      )}

      {!loading && !activeCategory && searchResults && (
        <ScrollView showsVerticalScrollIndicator={false}>
          {searchResults.length === 0 ? (
            <GlassSurface radius={22} intensity={45} contentStyle={styles.emptyCard}>
              <Text style={styles.empty}>No books match.</Text>
            </GlassSurface>
          ) : (
            <View style={styles.grid}>
              {searchResults.map((book) => (
                <BookGridTile key={book.id} book={book} tileSize={tileSize} onPress={() => setSelectedId(book.id)} />
              ))}
            </View>
          )}
        </ScrollView>
      )}

      {!loading && !activeCategory && !searchResults && (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.rows}>
          {books.length === 0 ? (
            <GlassSurface radius={22} intensity={45} contentStyle={styles.emptyCard}>
              <Text style={styles.empty}>No books yet — check back soon.</Text>
            </GlassSurface>
          ) : (
            <>
              <BundleShelf onOpenBook={(bookId) => setSelectedId(bookId)} />
              <MediaCategoryRow
                title="New Books"
                items={newBooks}
                cacheCategory="book-covers"
                onPressItem={(book) => setSelectedId(book.id)}
                onSeeAll={() => openCategory(NEW_BOOKS_KEY)}
              />
              {categories.map((cat) => (
                <MediaCategoryRow
                  key={cat}
                  title={cat}
                  items={booksByCategory[cat]}
                  cacheCategory="book-covers"
                  onPressItem={(book) => setSelectedId(book.id)}
                  onSeeAll={() => openCategory(cat)}
                />
              ))}
            </>
          )}
        </ScrollView>
      )}

      <BookUploadDialog
        visible={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={(book) => setBooks((prev) => [book, ...prev])}
      />

      <ManageCategoriesDialog
        visible={manageCategoriesOpen}
        categories={categories}
        onRename={handleRenameCategory}
        onClose={() => setManageCategoriesOpen(false)}
      />

      <BookDetailDialog
        book={selectedBook}
        isAdmin={isAdmin}
        opening={!!selectedBook && openingId === selectedBook.id}
        downloading={!!selectedBook && downloadingId === selectedBook.id}
        deleting={deleting}
        onClose={() => setSelectedId(null)}
        onRead={handleRead}
        onBuy={handleBuy}
        onDownload={handleDownload}
        onBuyDownload={handleBuyDownload}
        onEdit={handleEditBook}
        onDelete={handleDeleteBook}
      />

      <BookEditDialog
        visible={!!editingBook}
        book={editingBook}
        onClose={() => setEditingBook(null)}
        onSaved={handleBookSaved}
      />

      <PDFViewerModal
        book={viewingBook}
        onClose={() => {
          setViewingBook(null);
          onExitReader();
        }}
      />

      <AuthModal visible={authOpen} onClose={() => setAuthOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
    flex: 1,
  },
  adminRow: {
    flexDirection: 'row',
    gap: 10,
  },
  adminRowFlex: {
    flex: 1,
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
  categoriesButton: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: COLORS.glassBorder,
    borderStyle: 'dashed',
  },
  uploadButtonText: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: COLORS.textOnDark,
  },
  categoryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  backButton: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryHeaderTitle: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    color: COLORS.textOnDark,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 42,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    paddingHorizontal: 12,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    height: '100%',
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: COLORS.textOnDark,
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: COLORS.grey100,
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
  rows: {
    gap: 20,
    paddingBottom: 12,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GAP,
    paddingBottom: 12,
  },
  gridTileWrap: {},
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
    color: COLORS.grey100,
  },
});
