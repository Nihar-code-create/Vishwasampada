import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import LazyImage from './LazyImage';
import ShareButton from './ShareButton';
import { buildBookShareUrl } from '../lib/share';
import './BookDetailModal.css';

// Browser counterpart of components/BookDetailDialog.js in the root app —
// same fields (title/language/description/cost), adapted for a page
// instead of a native Modal. Unlike the app (which pays for one book at a
// time), acquiring a book here goes into the cart with a quantity instead
// of an instant "Buy" — see pages/Cart.jsx for the actual checkout. Read
// and "add to cart" are independent, not either/or: a free, already-
// readable book can still be added to the cart if a mod has priced it for
// physical delivery, and an owned paid book works the same way for
// delivery-only. See pages/Books.jsx for the handlers this calls into.
export default function BookDetailModal({ book, opening, downloading, downloadProgress, error, onClose, onRead, onBuyRead, onAddToCart, onDownload, onBuyDownload, isMod, onEdit, onDelete, deleting }) {
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  // Which edition is being looked at. Only ever meaningful for a book
  // published in more than one language.
  const [language, setLanguage] = useState(book?.language ?? '');

  // Picking a language swaps the whole edition on screen, not just the
  // blurb: a translation is uploaded with its own cover (book_editions
  // .cover_key), and showing the primary language's artwork over a Telugu
  // description made the two disagree about which book this is. Both fall
  // back to the book's own for an edition that never got one.
  const edition = book?.editions?.find((e) => e.language === language);
  const shownDescription = edition?.description ?? book?.description;
  const shownCover = edition?.coverUrl ?? book?.coverUrl;

  useEffect(() => {
    setLanguage(book?.language ?? '');
  }, [book?.id, book?.language]);

  useEffect(() => {
    setQuantity(1);
    setAdded(false);
  }, [book?.id]);

  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!book) return null;

  const multiLingual = book.languages?.length > 1;
  const canRead = book.isFree || book.hasAccess || book.freeForMod;
  // Reading a locked book is a purchase in its own right (POST
  // /books/:id/order), separate from and usually cheaper than buying the
  // downloadable PDF — so the dialog has to price both. Without this the
  // only figure on a button was the download price, which read as if
  // that were what the book cost.
  const readPrice = book.giftPrice ?? book.price;
  const canBuyRead = !canRead && !!onBuyRead && readPrice != null;
  const canDownload = book.downloadPrice != null || (book.freeForMod && book.hasDownloadAccess);

  // What this book would still cost to put in the cart: nothing for the
  // "unlock reading" part if it's already free or owned, plus delivery if
  // a mod has priced that in. Zero means there's nothing left to buy.
  const unlockPrice = canRead ? 0 : book.giftPrice ?? book.price ?? 0;
  const deliveryCost = book.deliveryCost ?? 0;
  const unitPrice = book.freeForMod ? 0 : unlockPrice + deliveryCost;
  const canAddToCart = onAddToCart && (book.freeForMod ? (book.price ?? 0) + deliveryCost > 0 : unitPrice > 0);

  function handleAddToCart() {
    onAddToCart(book, quantity, unitPrice);
    setAdded(true);
    setTimeout(() => setAdded(false), 1400);
  }

  return createPortal(
    <div className="book-modal" onClick={onClose} role="dialog" aria-modal="true">
      <div className="book-modal__card glass glass-strong" onClick={(e) => e.stopPropagation()}>
        <button className="book-modal__close" onClick={onClose} aria-label="Close">
          ✕
        </button>

        {/* Share sits beside the mod-only edit pencil, the same way the
            app's BookDetailDialog groups its top-left actions. The link
            it hands over opens this very dialog for whoever receives it
            — see lib/share.js and the /books/:bookId route. */}
        <div className="book-modal__tools">
          <ShareButton
            url={buildBookShareUrl(book.id)}
            title={book.title}
            text={`Read "${book.title}" on Vishwasampada:`}
            label="Share this book"
          />
          {isMod && (
            <button className="book-modal__edit" onClick={() => onEdit(book)} aria-label="Edit book">
              ✎
            </button>
          )}
          {isMod && !!onDelete && (
            <button
              className="book-modal__delete"
              onClick={() => onDelete(book)}
              disabled={deleting}
              aria-label="Delete book"
              title="Delete this book"
            >
              {deleting ? '…' : '🗑'}
            </button>
          )}
        </div>

        {/* Keyed on the cover so swapping editions remounts the image and
            the fade-in replays, rather than the old artwork sitting there
            until the new file has finished arriving. */}
        <LazyImage key={shownCover} src={shownCover} alt={book.title} className="book-modal__cover" aspectRatio="1 / 1.3" />

        <h2 className="book-modal__title">{book.title}</h2>
        {/* One language: just state it. Several: let them choose, which
            swaps the cover above and the description below, and decides
            which edition Read opens and Download fetches. */}
        {multiLingual ? (
          <select
            className="book-modal__lang"
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            aria-label="Language"
          >
            {book.languages.map((l) => (
              <option key={l} value={l}>{l}</option>
            ))}
          </select>
        ) : (
          !!book.language && <p className="book-modal__language">{book.language}</p>
        )}

        <div className={`book-modal__badge ${book.isFree || book.freeForMod ? 'book-modal__badge--free' : 'book-modal__badge--paid'}`}>
          {book.freeForMod ? <span>Free</span> : !book.isFree && book.hasAccess ? (
            <span>
              <span className="book-modal__strike">₹{book.price}</span> Paid
            </span>
          ) : !book.isFree && book.giftPrice != null ? (
            <span>
              <span className="book-modal__strike">₹{book.price}</span> ₹{book.giftPrice}
            </span>
          ) : (
            <span>{book.isFree ? 'Free' : `₹${book.price}`}</span>
          )}
        </div>

        {!!error && <p className="book-modal__error">{error}</p>}

        {/* Read and Download come straight after the title: they are what
            the dialog is for, and burying them under a long description
            meant scrolling past the blurb to reach them. Everything that
            describes the book follows underneath.

            Read is deliberately first and is the accent button: it is the
            cheaper, more common thing to want, and the one the price on
            the badge above refers to. Download sits under it as the
            secondary option. */}
        {(canRead || canBuyRead || canDownload) && (
          <div className="book-modal__actions">
            {(canRead || canBuyRead) && (
              <button
                className="btn btn-accent book-modal__action"
                onClick={() => (canRead ? onRead(book, language) : onBuyRead(book, language))}
                disabled={opening}
              >
                {opening ? 'Please wait…' : canRead ? 'Read book' : `Read for ₹${readPrice}`}
              </button>
            )}

            {canDownload && (
              <button
                className="btn btn-glass book-modal__action"
                onClick={() => (book.hasDownloadAccess ? onDownload(book, language) : onBuyDownload(book, language))}
                disabled={downloading}
              >
                {downloading
                  ? downloadProgress != null
                    ? `Downloading… ${Math.round(downloadProgress * 100)}%`
                    : 'Preparing…'
                  : book.hasDownloadAccess
                    ? multiLingual
                      ? `Download in ${language}`
                      : 'Download book'
                    : `Download for ₹${book.giftDownloadPrice ?? book.downloadPrice}`}
              </button>
            )}

            {/* Paying for the download buys the book, not one translation
                of it, and the entitlement is never spent — so say so,
                since a reader has no way to tell that re-picking the
                language above and pressing Download again is free. */}
            {canDownload && multiLingual && !downloading && (
              <p className="book-modal__download-note">
                {book.hasDownloadAccess
                  ? 'Yours for good — switch the language above and download it again whenever you like.'
                  : `One payment covers all ${book.languages.length} languages, downloadable as often as you like.`}
              </p>
            )}

            {/* Books are tens of megabytes, so a download with no visible
                progress reads as a dead button. When the response doesn't
                declare its length the bar falls back to a sweep, which
                still says "working" without claiming a figure it can't
                know. */}
            {downloading && (
              <div
                className={`book-modal__progress${downloadProgress == null ? ' book-modal__progress--unknown' : ''}`}
                role="progressbar"
                aria-label="Download progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={downloadProgress == null ? undefined : Math.round(downloadProgress * 100)}
              >
                <span style={downloadProgress == null ? undefined : { width: `${Math.round(downloadProgress * 100)}%` }} />
              </div>
            )}
          </div>
        )}

        {!!shownDescription && <p className="book-modal__description">{shownDescription}</p>}

        <p className="book-modal__meta">
          {book.accessCount} {book.isFree ? 'read this' : 'bought this'}
        </p>

        {canAddToCart && (
          <>
            <div className="book-modal__qty-row">
              <span className="text-grey">
                Quantity{!book.freeForMod && deliveryCost > 0 && <span className="book-modal__delivery-note"> · incl. ₹{deliveryCost} delivery</span>}
              </span>
              <div className="book-modal__qty">
                <button type="button" onClick={() => setQuantity((q) => Math.max(1, q - 1))} aria-label="Decrease quantity">
                  −
                </button>
                <span>{quantity}</span>
                <button type="button" onClick={() => setQuantity((q) => q + 1)} aria-label="Increase quantity">
                  +
                </button>
              </div>
            </div>
            <button className={`btn book-modal__action ${canRead ? 'btn-glass' : 'btn-accent'}`} onClick={handleAddToCart}>
              {added ? 'Added to cart ✓' : `Add to cart — ₹${(unitPrice * quantity).toFixed(2)}`}
            </button>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
