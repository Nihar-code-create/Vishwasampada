import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

import './Lightbox.css';

// One photo, full size, with the rest of the set still reachable: arrows
// on screen, ArrowLeft/ArrowRight on a keyboard, and a swipe on a touch
// screen. It wraps around at both ends, so there is no dead button at
// the edges of a set someone is browsing in a loop.
//
// `index` being null is what closes it; the caller owns which photo is
// showing so that opening one from the gallery is a single setState.
//
// Portalled to <body> rather than left where it is rendered: the gallery
// it opens from portals its own full-screen takeover there too, and a
// z-index only wins against a sibling. Rendered inside the page it would
// sit in #root's stacking context and lose to the takeover regardless of
// the number on it — which is exactly what hid these arrows.
export default function Lightbox({ items, index, alt, onIndexChange, onClose }) {
  const touchRef = useRef(null);
  const count = items?.length ?? 0;
  const open = index != null && count > 0;

  // Bound in the capture phase, and Escape stops there. The gallery
  // underneath listens for Escape on `document` too, and in the bubble
  // phase both would fire: one Escape would shut the photo *and* the
  // gallery behind it. Capturing runs first, so closing the photo
  // leaves the spread exactly where it was.
  useEffect(() => {
    if (!open) return undefined;
    function onKey(e) {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        onClose();
      } else if (e.key === 'ArrowRight') {
        onIndexChange((index + 1) % count);
      } else if (e.key === 'ArrowLeft') {
        onIndexChange((index - 1 + count) % count);
      }
    }
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [open, index, count, onIndexChange, onClose]);

  if (!open) return null;

  const src = items[index];
  const step = (by) => onIndexChange((index + by + count) % count);

  // A horizontal swipe moves through the set; anything shorter than the
  // threshold, or mostly vertical, is left alone so a tap still closes.
  function onTouchStart(e) {
    const t = e.changedTouches[0];
    touchRef.current = { x: t.clientX, y: t.clientY };
  }

  function onTouchEnd(e) {
    const start = touchRef.current;
    touchRef.current = null;
    if (!start || count < 2) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
  }

  return createPortal(
    <div className="lightbox" onClick={onClose} role="dialog" aria-modal="true">
      <img
        src={src}
        alt={alt}
        onClick={(e) => e.stopPropagation()}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      />

      <button className="lightbox__close" onClick={onClose} aria-label="Close">
        ✕
      </button>

      {count > 1 && (
        <>
          <button
            className="lightbox__nav lightbox__nav--prev"
            onClick={(e) => {
              e.stopPropagation();
              step(-1);
            }}
            aria-label="Previous photo"
          >
            ‹
          </button>
          <button
            className="lightbox__nav lightbox__nav--next"
            onClick={(e) => {
              e.stopPropagation();
              step(1);
            }}
            aria-label="Next photo"
          >
            ›
          </button>
          <span className="lightbox__count">
            {index + 1} / {count}
          </span>
        </>
      )}
    </div>,
    document.body
  );
}
