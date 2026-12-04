import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  deleteBook,
  deleteBookBundle,
  getBookBundles,
  getBookCategories,
  getBooks,
  patchBook,
  postBook,
  postBookDownloadOrder,
  postBookDownloadVerify,
  postBookOrder,
  postBookPresign,
  postBooksReorder,
  postBundleDownloadOrder,
  postBundleDownloadVerify,
  postBundleOrder,
  postBundleVerify,
  postBookVerify,
  postDownloadBook,
  postOpenBook,
} from '../lib/api';
import { openRazorpayCheckout } from '../lib/razorpay';
import { presignAndUpload } from '../lib/uploads';
import { BOOK_LANGUAGES } from '../lib/languages';
import { useAuth } from '../contexts/AuthContext';
import { useCart } from '../contexts/CartContext';
import { bookCartEnabled } from '../lib/cartAvailability';
import { useApiData, useDebouncedValue, invalidateApiCache } from '../lib/useApiData';
import { usePagination } from '../lib/usePagination';
import { useDragReorder } from '../lib/useDragReorder';
import { useRequireSignIn } from '../lib/useRequireSignIn';
import { buildCategories, categoryOf } from '../lib/categories';
import { DEFAULT_BOOK_CATEGORIES } from '../lib/bookCategories';
import BookCover from '../components/BookCover';
import CategoryPicker from '../components/CategoryPicker';
import SkeletonGrid from '../components/SkeletonGrid';
import Pagination from '../components/Pagination';
import CategoryBar, { ALL_CATEGORIES } from '../components/CategoryBar';
import BookDetailModal from '../components/BookDetailModal';
import BookReaderModal from '../components/BookReaderModal';
import BundleShelf from '../components/BundleShelf';
import BundleDetailModal from '../components/BundleDetailModal';
import CreateBundleDialog from '../components/CreateBundleDialog';
import DashboardBackLink from '../components/DashboardBackLink';
import './ContentPage.css';

// Bundles are filed under one fixed category server-side (see
// book_bundles in aws/schema.sql). The rail gets a chip for it so the
// stated category is a real filter and not just a label.
const BUNDLES_CATEGORY = 'Bundles';

// What the grid shows for each of a book's two prices. Mods read and
// download everything for free (freeForMod), an owner has already paid,
// and a gift price overrides the list price for this particular account
// — so the figure is only ever shown when there is really still
// something to pay.
function readPriceLabel(book) {
  if (book.isFree || book.freeForMod) return 'Free';
  if (book.hasAccess) return 'Unlocked';
  return `₹${book.giftPrice ?? book.price}`;
}

// A book with no download price simply isn't sold that way, so the row is
// left off rather than shown as a dash.
function showsDownloadPrice(book) {
  return book.downloadPrice != null || book.hasDownloadAccess;
}

function downloadPriceLabel(book) {
  if (book.freeForMod) return 'Free';
  if (book.hasDownloadAccess) return 'Unlocked';
  return `₹${book.giftDownloadPrice ?? book.downloadPrice}`;
}

// Pulls a usable filename out of a book title for the saved PDF — strips
// characters Windows/macOS both reject in filenames. The language is part
// of the name whenever one is known, so downloading the Telugu edition of
// a book already saved in English lands beside it instead of being
// renamed "Title (1).pdf" by the browser.
function filenameFor(title, language) {
  const clean = (s) => String(s).replace(/[\\/:*?"<>|]+/g, ' ').trim();
  const base = clean(title || 'book');
  return language ? `${base} (${clean(language)}).pdf` : `${base}.pdf`;
}

// Fetches the signed URL as a blob and saves it under the book's own name
// rather than handing the raw S3 URL to the browser, which would otherwise
// just display the PDF inline instead of downloading it. Falls back to
// opening the URL directly if the fetch is blocked (e.g. no CORS on the
// bucket) so the user can still save it via the browser's own PDF viewer.
//
// The body is read chunk by chunk rather than with res.blob() so the
// caller can show real progress: these books run to tens of megabytes and
// a button that only says "Please wait…" for a minute looks broken.
// Content-Length is CORS-safelisted, so the figure is readable even
// cross-origin; when it is missing `onProgress(null)` says as much and
// the caller shows an indeterminate bar instead of inventing a number.
async function triggerDownload(url, title, language, onProgress) {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error();
    const total = Number(res.headers.get('Content-Length') || 0);
    const blob = res.body && total > 0 ? await readWithProgress(res, total, onProgress) : await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filenameFor(title, language);
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(blobUrl);
  } catch {
    window.open(url, '_blank', 'noopener');
  }
}

async function readWithProgress(res, total, onProgress) {
  const reader = res.body.getReader();
  const chunks = [];
  let received = 0;
  onProgress?.(0);
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    onProgress?.(Math.min(1, received / total));
  }
  return new Blob(chunks, { type: res.headers.get('Content-Type') || 'application/pdf' });
}

// Mounted for both /books and /books/:bookId — one route with an
// optional segment (see src/App.jsx), so opening and closing a book's
// dialog navigates without remounting the page and throwing away the
// grid's search/category/page state.
//
// The URL is the single source of truth for which book is open, which is
// what lets a shared link (lib/share.js) land straight on the dialog and
// keeps the Share button inside it in step with the address bar.
export default function Books() {
  const { session, isMod } = useAuth();
  const { bookId } = useParams();
  const navigate = useNavigate();
  const requireSignIn = useRequireSignIn();
  // Which bundle is open lives in the URL (?bundle=<id>) rather than in
  // state, so the Share control inside the dialog has something real to
  // hand over and a shared /bundles/:id link opens straight onto it. Same
  // reasoning as :bookId above — see BundleShareRedirect in src/App.jsx
  // for why it is a query parameter and not a route of its own.
  const [searchParams, setSearchParams] = useSearchParams();
  const { addItem } = useCart();
  const { data, loading, error, refresh: refreshBooks } = useApiData('books', () => getBooks(), { ttlMs: 30_000 });
  const { data: bundleData, refresh: refreshBundles } = useApiData('book-bundles', () => getBookBundles(), {
    ttlMs: 30_000,
  });
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 250);
  const [books, setBooks] = useState([]);
  const [openingId, setOpeningId] = useState(null);
  const [downloadingId, setDownloadingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  // null while a download is being set up (or its size is unknown); a
  // 0–1 fraction once bytes are actually arriving.
  const [downloadProgress, setDownloadProgress] = useState(null);
  const [actionError, setActionError] = useState('');
  const [showUpload, setShowUpload] = useState(false);
  const [editingBook, setEditingBook] = useState(null);
  const [category, setCategory] = useState(ALL_CATEGORIES);
  const [bundles, setBundles] = useState([]);
  const [bundleBusy, setBundleBusy] = useState(false);
  const [bundleError, setBundleError] = useState('');
  const [showBundleForm, setShowBundleForm] = useState(false);
  const [deletingBundleId, setDeletingBundleId] = useState(null);
  // The book currently open in the flip-book reader, carrying the
  // short-lived signed URL openBook minted for it.
  const [reading, setReading] = useState(null);
  const [reorderError, setReorderError] = useState('');

  // Every category any book uses, not just the ones on this page's grid —
  // the upload form offers these, so it has to know about shelves whose
  // books happen to be filtered out or on another page. Mods only: it is
  // one more request and nothing else on the page reads it.
  const { data: categoryData } = useApiData(isMod ? 'book-categories' : null, () => getBookCategories(), {
    ttlMs: 5 * 60_000,
  });

  useEffect(() => {
    if (data?.books) setBooks(data.books);
  }, [data]);

  useEffect(() => {
    if (bundleData?.bundles) setBundles(bundleData.bundles);
  }, [bundleData]);

  const searchedBooks = useMemo(() => {
    if (!debouncedSearch.trim()) return books;
    const q = debouncedSearch.trim().toLowerCase();
    return books.filter(
      (b) => b.title?.toLowerCase().includes(q) || b.category?.toLowerCase().includes(q)
    );
  }, [books, debouncedSearch]);

  // Derived from the search results rather than every book, so the counts
  // describe what the grid can actually show and picking a chip can never
  // land on an empty page.
  const categories = useMemo(() => {
    // A real book could already carry "Bundles" as its own category, so
    // drop that before prepending the synthetic chip or the rail would
    // render two with the same key.
    const base = buildCategories(searchedBooks).filter((c) => c.key !== BUNDLES_CATEGORY);
    return bundles.length > 0
      ? [{ key: BUNDLES_CATEGORY, name: BUNDLES_CATEGORY, count: bundles.length }, ...base]
      : base;
  }, [searchedBooks, bundles.length]);

  // A search can strip out the category that was selected. Falling back to
  // "All" here keeps the rail and the grid agreeing without an effect.
  const activeCategory = categories.some((c) => c.key === category) ? category : ALL_CATEGORIES;

  // What the upload/edit form offers. The endpoint is the complete list,
  // but the loaded books are folded in as well so a category typed
  // moments ago is on offer before the five-minute cache expires.
  const knownCategories = useMemo(
    () => [...new Set([...(categoryData?.categories ?? []), ...books.map((b) => b.category)])],
    [categoryData, books]
  );

  const filteredBooks = useMemo(() => {
    if (activeCategory === ALL_CATEGORIES) return searchedBooks;
    // The Bundles chip is about the shelf above, not the grid — there are
    // no individual books to show under it.
    if (activeCategory === BUNDLES_CATEGORY) return [];
    return searchedBooks.filter((b) => categoryOf(b) === activeCategory);
  }, [searchedBooks, activeCategory]);

  const showBundles = activeCategory === ALL_CATEGORIES || activeCategory === BUNDLES_CATEGORY;
  const openBundleId = searchParams.get('bundle');
  const openBundle = openBundleId ? bundles.find((b) => b.id === openBundleId) ?? null : null;

  const setOpenBundleId = useCallback(
    (id) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (id) next.set('bundle', id);
          else next.delete('bundle');
          return next;
        },
        // Opening a bundle is a step the back button should undo;
        // closing it again should not pile a second entry on top.
        { replace: !id }
      );
    },
    [setSearchParams]
  );

  const { page, setPage, pageCount, pageItems } = usePagination(filteredBooks, 12);

  // Looked up in the full list rather than the filtered/paginated one,
  // so a shared link still opens a book the current search would hide.
  const selectedBook = bookId ? books.find((b) => b.id === bookId) ?? null : null;

  const openBook = (id) => navigate(`/books/${id}`);
  const closeBook = () => {
    setActionError('');
    if (bookId) navigate('/books', { replace: true });
  };

  // `language` is whichever edition the detail modal had selected; absent
  // means the book's primary one.
  const handleRead = async (book, language) => {
    if (requireSignIn()) return;
    setActionError('');
    setOpeningId(book.id);
    try {
      const { url } = await postOpenBook(book.id, language);
      if (!book.hasAccess) {
        setBooks((prev) =>
          prev.map((b) => (b.id === book.id ? { ...b, hasAccess: true, accessCount: b.accessCount + 1 } : b))
        );
      }
      // Opens in the in-page reader rather than a new tab: the browser's
      // own PDF viewer is a different site with a Download button on a
      // file the reader may only have paid to *read*. The detail modal
      // closes first so the reader is the only thing on screen.
      closeBook();
      // activeLanguage tracks which edition is on screen, so the reader's
      // picker shows where it is rather than always the primary.
      setReading({ ...book, url, activeLanguage: language || book.language });
    } catch (err) {
      setActionError(err.message || 'Could not open this book.');
    } finally {
      setOpeningId(null);
    }
  };

  // Swapping the edition on screen. Access was settled when the book was
  // opened — every language comes with the book — so this only fetches a
  // different file, never re-checks a purchase.
  const handleSwitchLanguage = async (language) => {
    const current = reading;
    if (!current || language === current.activeLanguage) return;
    try {
      const { url } = await postOpenBook(current.id, language);
      setReading((r) => (r && r.id === current.id ? { ...r, url, activeLanguage: language } : r));
    } catch (err) {
      // Deliberately not closing the reader: the edition they were already
      // reading is still perfectly good, so a failed switch should leave
      // them on it rather than throw them back to the grid.
      setActionError(err.message || 'Could not switch language.');
    }
  };

  // Buying the right to READ a locked book — the counterpart of
  // handleBuyDownload below, and the same order/verify pair the app's
  // BooksPage uses. The website had no path to this at all while the cart
  // is switched off (see lib/cartAvailability.js), so a paid book could
  // only ever be bought as a download, at the download price.
  const handleBuyRead = async (book, language) => {
    if (requireSignIn()) return;
    setActionError('');
    setOpeningId(book.id);
    try {
      const order = await postBookOrder(book.id);
      const payment = await openRazorpayCheckout(order, { title: book.title, email: session?.user?.email });
      await postBookVerify(book.id, payment);
      setBooks((prev) =>
        prev.map((b) =>
          b.id === book.id
            ? { ...b, hasAccess: true, accessCount: b.accessCount + 1, giftPrice: null }
            : b
        )
      );
      invalidateApiCache('books');
      // Straight into the reader, so paying and reading is one movement
      // — handleRead owns openingId from here (including clearing it).
      // In the edition they were looking at when they paid, not the
      // primary one.
      await handleRead({ ...book, hasAccess: true }, language);
    } catch (err) {
      if (!err.cancelled) setActionError(err.message || 'Payment failed.');
      setOpeningId(null);
    }
  };

  const handleAddToCart = (book, quantity, unitPrice) => {
    if (requireSignIn()) return;
    addItem({ id: book.id, title: book.title, price: unitPrice, imageUrl: book.coverUrl }, quantity);
  };

  const handleEditBook = (book) => {
    closeBook();
    setEditingBook(book);
  };

  // `language` is the edition picked in the detail modal. One download
  // purchase covers every language and is never used up, so this is free
  // to run again — for another edition or the same one — as often as the
  // buyer wants; the server re-checks the entitlement, not a quota.
  const handleDownload = async (book, language) => {
    if (requireSignIn()) return;
    setActionError('');
    setDownloadingId(book.id);
    setDownloadProgress(null);
    try {
      const { url } = await postDownloadBook(book.id, language);
      await triggerDownload(url, book.title, language || book.language, setDownloadProgress);
    } catch (err) {
      setActionError(err.message || 'Could not download this book.');
    } finally {
      setDownloadingId(null);
      setDownloadProgress(null);
    }
  };

  const handleBuyDownload = async (book, language) => {
    if (requireSignIn()) return;
    setActionError('');
    setDownloadingId(book.id);
    try {
      const order = await postBookDownloadOrder(book.id);
      const payment = await openRazorpayCheckout(order, { title: book.title, email: session?.user?.email });
      await postBookDownloadVerify(book.id, payment);
      setBooks((prev) => prev.map((b) => (b.id === book.id ? { ...b, hasDownloadAccess: true, giftDownloadPrice: null } : b)));
      await handleDownload({ ...book, hasDownloadAccess: true }, language);
    } catch (err) {
      if (!err.cancelled) setActionError(err.message || 'Payment failed.');
      setDownloadingId(null);
    }
  };

  // Mods can take any book down, not just the ones they uploaded — the
  // server checks nothing beyond isAdmin. book_access and book_downloads
  // cascade off books, so everyone who bought it loses it; the warning
  // says that outright rather than letting it be discovered afterwards.
  const handleDeleteBook = async (book) => {
    const warning =
      `Delete "${book.title}" permanently?\n\n` +
      'Its PDFs and covers in every language go too, and anyone who bought ' +
      'it loses access. This cannot be undone.';
    if (!window.confirm(warning)) return;
    setActionError('');
    setDeletingId(book.id);
    try {
      await deleteBook(book.id);
      setBooks((prev) => prev.filter((b) => b.id !== book.id));
      invalidateApiCache('books');
      // A bundle holds its own copy of each book, so the shelf would go on
      // offering one that no longer exists. Refetched rather than filtered
      // locally because the server also recomputes the bundle's cover fan
      // and book count from what is left.
      refreshBundles();
      closeBook();
    } catch (err) {
      setActionError(err.message || 'Could not delete this book.');
    } finally {
      setDeletingId(null);
    }
  };

  // ---- mod drag-to-reorder --------------------------------------------
  // The grid is searched, filtered by category and paginated, but the
  // order being edited is the library's — one `position` per book, which
  // listBooks sorts everyone's grid by. So a drag moves the book inside
  // the *full* list, to wherever the card it was dropped on sits there.
  // Every other book keeps its relative place, which is what makes the
  // result read correctly inside a filtered view as well.
  const moveBook = useCallback((fromId, toId) => {
    setBooks((prev) => {
      const from = prev.findIndex((b) => b.id === fromId);
      const to = prev.findIndex((b) => b.id === toId);
      if (from < 0 || to < 0 || from === to) return prev;
      const next = prev.slice();
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  }, []);

  // moveBook runs on pointermove, whose state updates React is free to
  // batch; reading `books` straight out of the closure on release could
  // therefore miss the last move. The ref is written from an effect (so
  // never during render) and is settled by the time a pointer is lifted.
  const booksRef = useRef(books);
  useEffect(() => {
    booksRef.current = books;
  }, [books]);

  const commitOrder = useCallback(async () => {
    setReorderError('');
    const ordered = booksRef.current.map((b) => b.id);
    try {
      await postBooksReorder(ordered);
      invalidateApiCache('books');
    } catch (err) {
      // Includes the 409 for "someone else added or removed a book while
      // you were dragging". Either way the server's order is the real one
      // now, so take it back rather than leaving the grid showing an
      // arrangement nobody else can see.
      setReorderError(err.message || 'Could not save the new order.');
      refreshBooks();
    }
  }, [refreshBooks]);

  const { draggingId, getItemProps } = useDragReorder({
    enabled: isMod,
    onMove: moveBook,
    onDrop: commitOrder,
  });

  // Buying a bundle is the same Razorpay order/verify pair a single book
  // uses; the server fans the payment out into per-book access rows, so
  // every book in it has to be marked owned locally too.
  const buyBundle = async (bundle, kind) => {
    if (requireSignIn()) return;
    setBundleError('');
    setBundleBusy(true);
    try {
      const order = kind === 'download'
        ? await postBundleDownloadOrder(bundle.id)
        : await postBundleOrder(bundle.id);
      const payment = await openRazorpayCheckout(order, {
        title: bundle.title,
        email: session?.user?.email,
      });
      if (kind === 'download') await postBundleDownloadVerify(bundle.id, payment);
      else await postBundleVerify(bundle.id, payment);

      const ids = new Set(bundle.books.map((b) => b.id));
      setBundles((prev) =>
        prev.map((b) =>
          b.id === bundle.id
            ? { ...b, ...(kind === 'download' ? { hasDownloadAccess: true } : { hasAccess: true }) }
            : b
        )
      );
      setBooks((prev) =>
        prev.map((b) =>
          ids.has(b.id)
            ? { ...b, ...(kind === 'download' ? { hasDownloadAccess: true } : { hasAccess: true }) }
            : b
        )
      );
      invalidateApiCache('books');
      invalidateApiCache('book-bundles');
    } catch (err) {
      if (!err.cancelled) setBundleError(err.message || 'Payment failed.');
    } finally {
      setBundleBusy(false);
    }
  };

  const handleDeleteBundle = async (bundle) => {
    if (!window.confirm(`Delete the bundle "${bundle.title}"? Books already bought stay bought.`)) return;
    setDeletingBundleId(bundle.id);
    try {
      await deleteBookBundle(bundle.id);
      setBundles((prev) => prev.filter((b) => b.id !== bundle.id));
      invalidateApiCache('book-bundles');
    } catch (err) {
      setBundleError(err.message || 'Could not delete that bundle.');
    } finally {
      setDeletingBundleId(null);
    }
  };

  return (
    <div className="container content-page">
      <DashboardBackLink />
      <div className="content-page__header">
        <h1>Read E-Books</h1>
        <div className="row" style={{ gap: 10 }}>
          <div className="field content-page__search">
            <input
              placeholder="Search books or category…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {isMod && (
            <button className="btn btn-glass" onClick={() => setShowUpload((s) => !s)}>
              {showUpload ? 'Close' : '+ Upload a book'}
            </button>
          )}
          {isMod && (
            <button className="btn btn-glass" onClick={() => setShowBundleForm(true)}>
              + Create a bundle
            </button>
          )}
        </div>
      </div>

      {showUpload && (
        <BookForm
          categories={knownCategories}
          onSaved={(book) => {
            invalidateApiCache('books');
            invalidateApiCache('book-categories');
            setBooks((prev) => [book, ...prev]);
            setShowUpload(false);
          }}
        />
      )}

      {editingBook && (
        <EditBookDialog
          book={editingBook}
          categories={knownCategories}
          onClose={() => setEditingBook(null)}
          onSaved={(book) => {
            invalidateApiCache('books');
            invalidateApiCache('book-categories');
            setBooks((prev) => prev.map((b) => (b.id === book.id ? { ...b, ...book } : b)));
            setEditingBook(null);
          }}
        />
      )}

      {showBundles && (
        <BundleShelf
          bundles={bundles}
          isMod={isMod}
          deletingId={deletingBundleId}
          onDelete={handleDeleteBundle}
          onOpen={(bundle) => {
            setBundleError('');
            setOpenBundleId(bundle.id);
          }}
        />
      )}

      <CategoryBar
        categories={categories}
        value={activeCategory}
        label="Filter books by category"
        onChange={(next) => {
          setCategory(next);
          setPage(1);
        }}
      />

      {loading && !data && <SkeletonGrid count={8} />}
      {error && !loading && (
        <p className="content-page__error">Couldn't load books — {error.message}</p>
      )}
      {!loading && !error && filteredBooks.length === 0 && activeCategory !== BUNDLES_CATEGORY && (
        <p className="content-page__empty">No books match your search yet.</p>
      )}
      {/* A shared link to a book that has since been taken down (or that
          this account can't see) would otherwise just show the plain grid
          with no hint of why. */}
      {!!bookId && !loading && !error && books.length > 0 && !selectedBook && (
        <p className="content-page__empty">That shared book isn't available any more.</p>
      )}
      {/* The same for a shared bundle link (/bundles/:id, which lands here
          as ?bundle=:id) pointing at a bundle that has since been deleted.
          Gated on the shelf having loaded, so it never flashes up in the
          moment between arriving and the bundles arriving. */}
      {!!openBundleId && !loading && !error && bundles.length > 0 && !openBundle && (
        <p className="content-page__empty">That shared bundle isn't available any more.</p>
      )}

      {/* Only worth saying once there are two cards to swap. The order is
          the library's, not this view's, which is why it is worded as
          what everyone will see rather than what this grid will show. */}
      {isMod && filteredBooks.length > 1 && (
        <p className="content-page__reorder-hint">
          Hold a book and drag it to reorder the library — the order you leave is the order everyone sees.
        </p>
      )}
      {!!reorderError && <p className="content-page__error">{reorderError}</p>}

      {filteredBooks.length > 0 && (
        <>
          <div className="grid grid-cards">
            {pageItems.map((book) => (
              <article
                key={book.id}
                className={`glass card card--clickable${draggingId === book.id ? ' card--dragging' : ''}`}
                role="button"
                tabIndex={0}
                onClick={() => openBook(book.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') openBook(book.id);
                }}
                {...getItemProps(book.id)}
              >
                <BookCover src={book.coverUrl} alt={book.title}>
                  {!book.isFree && !book.freeForMod && (
                    <span className="badge card__badge">{book.hasAccess ? 'Owned' : 'Paid'}</span>
                  )}
                </BookCover>
                <div className="card__body">
                  <h3 className="card__title">{book.title}</h3>
                  <p className="card__meta">{book.category} · {book.language}</p>
                  {/* Both prices, each labelled. The card used to show a
                      single bare figure, which gave no way to tell the
                      read price from the download price — and a book
                      priced only for download showed nothing at all about
                      what reading it costs. */}
                  <div className="card__footer card__footer--prices">
                    <span className="card__price-row">
                      <span className="card__price-label">Read</span>
                      <span className="card__price">{readPriceLabel(book)}</span>
                    </span>
                    {showsDownloadPrice(book) && (
                      <span className="card__price-row">
                        <span className="card__price-label">Download</span>
                        <span className="card__price">{downloadPriceLabel(book)}</span>
                      </span>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
          <Pagination page={page} pageCount={pageCount} onChange={setPage} />
        </>
      )}

      <BookDetailModal
        book={selectedBook}
        opening={!!selectedBook && openingId === selectedBook.id}
        downloading={!!selectedBook && downloadingId === selectedBook.id}
        downloadProgress={downloadProgress}
        error={selectedBook ? actionError : ''}
        onClose={closeBook}
        onRead={handleRead}
        onBuyRead={handleBuyRead}
        onAddToCart={bookCartEnabled ? handleAddToCart : undefined}
        onDownload={handleDownload}
        onBuyDownload={handleBuyDownload}
        isMod={isMod}
        onEdit={handleEditBook}
        onDelete={handleDeleteBook}
        deleting={!!selectedBook && deletingId === selectedBook.id}
      />

      <BundleDetailModal
        bundle={openBundle}
        busy={bundleBusy}
        error={bundleError}
        onClose={() => {
          setOpenBundleId(null);
          setBundleError('');
        }}
        // The bundle carries a trimmed copy of each book; the grid's copy
        // is the one with access flags and gift prices on it, so hand
        // BookDetailModal that and fall back only if it has been filtered
        // out of the loaded list.
        onOpenBook={(id) => openBook(id)}
        onBuy={(bundle) => buyBundle(bundle, 'purchase')}
        onBuyDownload={(bundle) => buyBundle(bundle, 'download')}
      />

      {reading && <BookReaderModal
          book={reading}
          onClose={() => setReading(null)}
          onSwitchLanguage={handleSwitchLanguage}
        />}

      {showBundleForm && (
        <CreateBundleDialog
          books={books}
          onClose={() => setShowBundleForm(false)}
          onCreated={(bundle) => {
            invalidateApiCache('book-bundles');
            setBundles((prev) => [bundle, ...prev]);
            setShowBundleForm(false);
          }}
        />
      )}
    </div>
  );
}

// Editing floats over whatever is already on screen instead of pushing a
// form in at the top of the page. The old inline version was easy to miss
// entirely: a mod scrolled halfway down the grid pressed the pencil, the
// dialog closed, and the form appeared off-screen above them, so nothing
// appeared to happen. Uploading stays inline — it is started from a button
// at the top of the page, where its form is already in view.
function EditBookDialog({ book, categories, onClose, onSaved }) {
  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div
      className="admin-form-dialog"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Edit ${book.title}`}
    >
      <div className="admin-form-dialog__card glass glass-strong" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="admin-form-dialog__close" onClick={onClose} aria-label="Close">
          ✕
        </button>
        <h2 className="admin-form-dialog__title">Edit “{book.title}”</h2>
        <BookForm initial={book} categories={categories} onSaved={onSaved} onCancel={onClose} />
      </div>
    </div>,
    document.body
  );
}

// Creates a new book (no `initial`) or edits an existing one (`initial`
// set, PATCHes instead of POSTs) — mirrors BookUploadDialog/BookEditDialog
// in the root app being two screens, just folded into one component here.
// The PDF itself still isn't replaceable in edit mode (see updateBook in
// the Lambda) — only the cover, metadata, and prices can change.
function BookForm({ initial, categories = [], onSaved, onCancel }) {
  const isEdit = !!initial;
  const [form, setForm] = useState(() => ({
    title: initial?.title ?? '',
    description: initial?.description ?? '',
    language: initial?.language ?? '',
    category: initial?.category ?? '',
    isFree: initial?.isFree ?? true,
    price: initial?.price ?? '',
    downloadPrice: initial?.downloadPrice ?? '',
    deliveryCost: initial?.deliveryCost ?? '',
  }));
  const [coverFile, setCoverFile] = useState(null);
  const [pdfFile, setPdfFile] = useState(null);
  // Further languages of this same book, each its own PDF + cover. Only
  // ever additions: an edition that already exists is edited by re-uploading
  // the book, the same rule the primary PDF has always followed.
  const [editions, setEditions] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Languages this book already covers, so the picker can't offer one twice
  // (the backend rejects it, but the choice shouldn't be offered at all).
  const taken = new Set([form.language, ...(initial?.languages ?? []), ...editions.map((e) => e.language)]);

  function update(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function updateEdition(i, key, value) {
    setEditions((list) => list.map((e, n) => (n === i ? { ...e, [key]: value } : e)));
  }

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    if (!form.language) {
      setError('Choose a language');
      return;
    }
    if (!isEdit && !coverFile) {
      setError('Pick a cover image');
      return;
    }
    if (!isEdit && !pdfFile) {
      setError('Pick the book PDF');
      return;
    }
    // Checked here rather than with `required` on the inputs: a file input
    // inside a dynamically added row reports validity in a way that is easy
    // to miss, and this names the offending language.
    for (const e of editions) {
      if (!e.language) {
        setError('Choose a language for every added edition');
        return;
      }
      if (!e.pdf) {
        setError(`Add a PDF for the ${e.language} edition`);
        return;
      }
      if (!e.cover) {
        setError(`Add a cover for the ${e.language} edition`);
        return;
      }
    }
    setSaving(true);
    try {
      const payload = {
        title: form.title,
        description: form.description,
        language: form.language,
        category: form.category,
        isFree: form.isFree,
        price: form.isFree ? null : Number(form.price),
        downloadPrice: form.downloadPrice === '' ? null : Number(form.downloadPrice),
        deliveryCost: form.deliveryCost === '' ? null : Number(form.deliveryCost),
      };
      if (coverFile) payload.coverKey = await presignAndUpload(postBookPresign, 'cover', coverFile);

      // Uploaded in series rather than with Promise.all: these are whole
      // PDFs, and firing several multi-megabyte PUTs at once on a phone
      // connection makes all of them slower and any of them likelier to
      // time out.
      if (editions.length) {
        const uploaded = [];
        for (const e of editions) {
          uploaded.push({
            language: e.language,
            description: e.description,
            s3Key: await presignAndUpload(postBookPresign, 'pdf', e.pdf),
            coverKey: await presignAndUpload(postBookPresign, 'cover', e.cover),
          });
        }
        payload.editions = uploaded;
      }

      if (isEdit) {
        const { book } = await patchBook(initial.id, payload);
        onSaved(book);
      } else {
        payload.s3Key = await presignAndUpload(postBookPresign, 'pdf', pdfFile);
        const { book } = await postBook(payload);
        onSaved(book);
      }
    } catch (err) {
      setError(err.message || `Could not ${isEdit ? 'save' : 'upload'} this book`);
    } finally {
      setSaving(false);
    }
  }

  // In edit mode the dialog's card is already the glass surface, so the
  // form drops its own panel rather than nesting one inside the other.
  return (
    <form className={`admin-upload-form${isEdit ? '' : ' glass glass-panel'}`} onSubmit={onSubmit}>
      <div className="row admin-upload-form__row">
        <div className="field">
          <label>Title</label>
          <input required value={form.title} onChange={(e) => update('title', e.target.value)} />
        </div>
        <div className="field">
          <label>Language</label>
          <select required value={form.language} onChange={(e) => update('language', e.target.value)}>
            <option value="" disabled>
              Choose…
            </option>
            {BOOK_LANGUAGES.map((lang) => (
              <option key={lang} value={lang}>
                {lang}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="book-category">Category</label>
          <CategoryPicker
            id="book-category"
            value={form.category}
            onChange={(next) => update('category', next)}
            existing={categories}
            suggestions={DEFAULT_BOOK_CATEGORIES}
          />
        </div>
      </div>

      <div className="field">
        <label>Description</label>
        <textarea rows={2} value={form.description} onChange={(e) => update('description', e.target.value)} />
      </div>

      <div className="row admin-upload-form__row">
        <label className="row" style={{ gap: 8 }}>
          <input type="checkbox" checked={form.isFree} onChange={(e) => update('isFree', e.target.checked)} />
          Free to read
        </label>
        {!form.isFree && (
          <div className="field">
            <label>Price to read (₹)</label>
            <input type="number" min="1" step="0.01" required value={form.price} onChange={(e) => update('price', e.target.value)} />
          </div>
        )}
        <div className="field">
          <label>Download price (₹, optional)</label>
          <input type="number" min="1" step="0.01" value={form.downloadPrice} onChange={(e) => update('downloadPrice', e.target.value)} />
        </div>
        <div className="field">
          <label>Delivery cost (₹, optional)</label>
          <input type="number" min="0" step="0.01" value={form.deliveryCost} onChange={(e) => update('deliveryCost', e.target.value)} />
        </div>
      </div>

      <div className="row admin-upload-form__row">
        <div className="field">
          <label>Cover image{isEdit && ' (leave blank to keep the current one)'}</label>
          <input type="file" accept="image/*" required={!isEdit} onChange={(e) => setCoverFile(e.target.files[0])} />
        </div>
        {!isEdit && (
          <div className="field">
            <label>Book PDF</label>
            <input type="file" accept="application/pdf" required onChange={(e) => setPdfFile(e.target.files[0])} />
          </div>
        )}
      </div>

      {/* Other languages of the same book. One price covers all of them —
          buying the book grants every edition — so there is nothing to
          price per row, only a language, a PDF and a cover. */}
      <div className="book-editions">
        {initial?.languages?.length > 1 && (
          <p className="book-editions__existing">
            Already published in {initial.languages.join(', ')}. Adding a
            language here does not replace an existing one.
          </p>
        )}

        {editions.map((e, i) => (
          <div className="book-editions__row" key={i}>
            <div className="row admin-upload-form__row">
              <div className="field">
                <label>Language</label>
                <select value={e.language} onChange={(ev) => updateEdition(i, 'language', ev.target.value)}>
                  <option value="">Choose a language</option>
                  {BOOK_LANGUAGES.filter((l) => l === e.language || !taken.has(l)).map((l) => (
                    <option key={l} value={l}>{l}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Cover image</label>
                <input type="file" accept="image/*" onChange={(ev) => updateEdition(i, 'cover', ev.target.files[0])} />
              </div>
              <div className="field">
                <label>Book PDF</label>
                <input type="file" accept="application/pdf" onChange={(ev) => updateEdition(i, 'pdf', ev.target.files[0])} />
              </div>
            </div>
            {/* Optional — an edition with no description of its own shows
                the book's. Useful because a translation usually wants its
                blurb in its own language too. */}
            <div className="field">
              <label>Description in this language (optional)</label>
              <textarea
                rows={2}
                value={e.description}
                onChange={(ev) => updateEdition(i, 'description', ev.target.value)}
              />
            </div>
            <button
              type="button"
              className="book-editions__remove"
              onClick={() => setEditions((list) => list.filter((_, n) => n !== i))}
              aria-label={`Remove the ${e.language || 'new'} edition`}
            >
              Remove
            </button>
          </div>
        ))}

        <button
          type="button"
          className="btn btn-glass book-editions__add"
          onClick={() => setEditions((list) => [...list, { language: '', pdf: null, cover: null, description: '' }])}
          // Nothing left to offer once every language is spoken for.
          disabled={BOOK_LANGUAGES.every((l) => taken.has(l))}
        >
          + Add language
        </button>
      </div>

      {error && <p className="field-error">{error}</p>}
      <div className="row" style={{ gap: 10 }}>
        <button className="btn btn-accent" disabled={saving}>
          {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Publish book'}
        </button>
        {isEdit && (
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
