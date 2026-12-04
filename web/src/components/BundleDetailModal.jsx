import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import CircularCarousel from './CircularCarousel';
import ShareButton from './ShareButton';
import { buildBundleShareUrl } from '../lib/share';
import './BundleDetailModal.css';

// What a user sees after tapping a bundle on the e-books shelf.
//
// Deliberately not a dialog box: there is no panel, no card, no border.
// The page itself blurs away and the bundle's content stands directly on
// top of it, so the books are the only thing with edges. Still a real
// dialog to assistive tech and still closes on Escape or a click on the
// blurred backdrop.
//
// Picking a cover hands that book up to Books.jsx, which opens the
// ordinary BookDetailModal over the top — so a book inside a bundle
// offers exactly the same read/buy actions as it does in the grid.
export default function BundleDetailModal({
  bundle,
  onClose,
  onOpenBook,
  onBuy,
  onBuyDownload,
  busy,
  error,
}) {
  // The carousel reports its centred index on mount, so opening a
  // different bundle resets this on its own — no effect needed. It is
  // still clamped on read, because that report lands one render after a
  // shorter bundle has already been handed to us.
  const [focused, setFocused] = useState(0);

  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!bundle) return null;

  const slides = bundle.books.map((b) => ({ id: b.id, src: b.coverUrl, title: b.title }));
  const current = bundle.books[Math.min(focused, bundle.books.length - 1)];
  const saving =
    !bundle.freeForMod && bundle.originalPrice != null ? Math.round(bundle.originalPrice - bundle.price) : null;

  return createPortal(
    <div className="bundle-view" onClick={onClose} role="dialog" aria-modal="true" aria-label={bundle.title}>
      {/* Stops a click on the content from closing, without drawing a
          panel around it. */}
      <div className="bundle-view__content" onClick={(e) => e.stopPropagation()}>
        <button className="bundle-view__close" onClick={onClose} aria-label="Close">
          ✕
        </button>

        {/* The counterpart of the Share control in BookDetailModal. The
            link opens this bundle for whoever receives it — see
            lib/share.js and the /bundles/:bundleId route. Signed out they
            will still see the bundle and its books; only reading and
            downloading asks them to sign in. */}
        <div className="bundle-view__tools">
          <ShareButton
            url={buildBundleShareUrl(bundle.id)}
            title={bundle.title}
            text={`"${bundle.title}" on Vishwasampada:`}
            label="Share this bundle"
          />
        </div>

        <header className="bundle-view__head">
          <span className="badge">{bundle.category}</span>
          <h2 className="bundle-view__title">{bundle.title}</h2>
          {bundle.description && <p className="bundle-view__desc">{bundle.description}</p>}
          <p className="bundle-view__prices">
            {!bundle.freeForMod && bundle.originalPrice != null && <s className="bundle-view__was">₹{bundle.originalPrice}</s>}
            <span className="bundle-view__now">{bundle.freeForMod ? 'Free' : `₹${bundle.price}`}</span>
            {saving > 0 && <span className="bundle-view__save">Save ₹{saving}</span>}
          </p>
          <p className="bundle-view__count">
            {bundle.bookCount} {bundle.bookCount === 1 ? 'book' : 'books'} in this bundle
          </p>
        </header>

        <CircularCarousel
          slides={slides}
          onSelect={setFocused}
          onActivate={(slide) => onOpenBook(slide.id)}
          label={`Books in ${bundle.title}`}
        />

        {/* Names the cover currently at the front, which the carousel
            itself deliberately does not render on the cards. */}
        <p className="bundle-view__focused">
          {current ? current.title : ''}
          <span className="bundle-view__hint">Tap a cover to open it</span>
        </p>

        {!!error && <p className="bundle-view__error">{error}</p>}

        <div className="bundle-view__actions">
          {bundle.hasAccess ? (
            <span className="bundle-view__owned">{bundle.freeForMod ? 'Included in your account' : 'You own this bundle'}</span>
          ) : (
            <button className="btn btn-accent" disabled={busy} onClick={() => onBuy(bundle)}>
              {busy ? 'Opening checkout…' : `Buy bundle — ₹${bundle.price}`}
            </button>
          )}
          {bundle.downloadPrice != null && !bundle.hasDownloadAccess && (
            <button className="btn btn-glass" disabled={busy} onClick={() => onBuyDownload(bundle)}>
              Download all — ₹{bundle.downloadPrice}
            </button>
          )}
          {bundle.hasDownloadAccess && <span className="bundle-view__owned">Downloads unlocked</span>}
        </div>
      </div>
    </div>,
    document.body
  );
}
