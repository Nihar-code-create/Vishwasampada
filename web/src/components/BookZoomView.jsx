import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usePdfPages } from '../lib/usePdfPages';

// A close reading of whatever is face-up in the book: the same pages,
// re-rasterised large, on a surface you can pinch, scroll and drag.
//
// The book itself can't host the zoom, because a one-finger drag there
// already means "turn the leaf" — so this is a separate surface where a
// drag means pan and nothing competes for it. It runs its own page cache
// (usePdfPages is per-caller) so the big rasters live and die with the
// overlay instead of evicting the book's own, much smaller, ones.
const MIN_SCALE = 1;
const MAX_SCALE = 6;
const DOUBLE_TAP_SCALE = 2.5;
// Asks the cache for the largest raster it will produce. At 1x this is
// far more than the screen needs; the point is the other five steps.
const ZOOM_RENDER_WIDTH = 2400;
const GAP = 10;

export default function BookZoomView({ doc, pageNumbers, lowRes, rotation, aspect, onClose }) {
  const viewRef = useRef(null);
  const contentRef = useRef(null);
  const pointersRef = useRef(new Map());
  const pinchRef = useRef(null);
  const lastTapRef = useRef(0);

  const [view, setView] = useState({ w: 0, h: 0 });
  const [content, setContent] = useState({ w: 0, h: 0 });
  const [transform, setTransform] = useState({ s: 1, x: 0, y: 0 });

  const hiRes = usePdfPages(doc, pageNumbers, ZOOM_RENDER_WIDTH, rotation);

  useEffect(() => {
    const el = viewRef.current;
    if (!el) return undefined;
    const measure = () => setView({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // 100% means the pages fit, not that they fill the width — opening
  // straight into a view you already have to drag around would be a
  // worse starting point than the book itself. The spread stays side by
  // side on a landscape screen and stacks on a portrait one, so what is
  // on screen still matches what was face-up in the book.
  const count = pageNumbers.length || 1;
  const sideBySide = count === 2 && view.w >= view.h;
  const pageW = Math.max(
    1,
    Math.floor(
      sideBySide
        ? Math.min((view.w - GAP) / 2, view.h / aspect)
        : Math.min(view.w, (view.h - (count - 1) * GAP) / (count * aspect))
    )
  );

  // The content's own (unscaled) size drives every clamp, and it changes
  // whenever a page swaps its placeholder for a real image.
  useLayoutEffect(() => {
    const el = contentRef.current;
    if (!el) return undefined;
    const measure = () => setContent({ w: el.offsetWidth, h: el.offsetHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const clampOffset = useCallback(
    (s, x, y) => {
      const w = content.w * s;
      const h = content.h * s;
      return {
        // Anything smaller than the viewport is centred rather than
        // pinned to a corner; anything larger is kept from being dragged
        // past its own edges.
        x: w <= view.w ? (view.w - w) / 2 : Math.min(0, Math.max(view.w - w, x)),
        y: h <= view.h ? (view.h - h) / 2 : Math.min(0, Math.max(view.h - h, y)),
      };
    },
    [content.w, content.h, view.w, view.h]
  );

  // Keeps the point under the cursor (or between the fingers) still while
  // the scale changes around it.
  const zoomAt = useCallback(
    (factor, px, py) => {
      setTransform((prev) => {
        const s = Math.min(MAX_SCALE, Math.max(MIN_SCALE, prev.s * factor));
        const k = s / prev.s;
        const x = px - (px - prev.x) * k;
        const y = py - (py - prev.y) * k;
        return { s, ...clampOffset(s, x, y) };
      });
    },
    [clampOffset]
  );

  // Re-settle whenever the frame or the content resizes under a transform
  // that was valid for the old one.
  useEffect(() => {
    setTransform((prev) => ({ ...prev, ...clampOffset(prev.s, prev.x, prev.y) }));
  }, [clampOffset]);

  const zoomToCentre = useCallback(
    (factor) => zoomAt(factor, view.w / 2, view.h / 2),
    [zoomAt, view.w, view.h]
  );

  const reset = useCallback(() => {
    setTransform({ s: 1, ...clampOffset(1, 0, 0) });
  }, [clampOffset]);

  // Wheel has to be bound by hand: React's onWheel is passive, so it
  // can't preventDefault, and the page behind would scroll instead.
  useEffect(() => {
    const el = viewRef.current;
    if (!el) return undefined;
    function onWheel(e) {
      e.preventDefault();
      // Plain wheel scrolls the page like any document; the modifier is
      // what zooms, matching every other PDF viewer.
      if (e.ctrlKey || e.metaKey) {
        const rect = el.getBoundingClientRect();
        zoomAt(Math.exp(-e.deltaY / 240), e.clientX - rect.left, e.clientY - rect.top);
      } else {
        setTransform((prev) => ({ ...prev, ...clampOffset(prev.s, prev.x - e.deltaX, prev.y - e.deltaY) }));
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt, clampOffset]);

  useEffect(() => {
    function onKey(e) {
      if (e.key === '+' || e.key === '=') zoomToCentre(1.3);
      else if (e.key === '-' || e.key === '_') zoomToCentre(1 / 1.3);
      else if (e.key === '0') reset();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [zoomToCentre, reset]);

  function localPoint(e) {
    const rect = viewRef.current.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function onPointerDown(e) {
    const el = e.currentTarget;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // Safari throws for a pointer that has already been released.
    }
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2) {
      const [a, b] = [...pointersRef.current.values()];
      pinchRef.current = { distance: Math.hypot(a.x - b.x, a.y - b.y) };
    }
  }

  function onPointerMove(e) {
    const pointers = pointersRef.current;
    const previous = pointers.get(e.pointerId);
    if (!previous) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.size >= 2 && pinchRef.current) {
      const [a, b] = [...pointers.values()];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchRef.current.distance > 0) {
        const rect = viewRef.current.getBoundingClientRect();
        zoomAt(
          distance / pinchRef.current.distance,
          (a.x + b.x) / 2 - rect.left,
          (a.y + b.y) / 2 - rect.top
        );
      }
      pinchRef.current.distance = distance;
      return;
    }

    const dx = e.clientX - previous.x;
    const dy = e.clientY - previous.y;
    setTransform((prev) => ({ ...prev, ...clampOffset(prev.s, prev.x + dx, prev.y + dy) }));
  }

  function onPointerUp(e) {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) pinchRef.current = null;

    // Double tap toggles between fitted and a comfortable reading zoom,
    // the one gesture people try before any button.
    if (e.type === 'pointerup' && pointersRef.current.size === 0) {
      const now = Date.now();
      if (now - lastTapRef.current < 300) {
        const point = localPoint(e);
        if (transform.s > 1.05) reset();
        else zoomAt(DOUBLE_TAP_SCALE, point.x, point.y);
        lastTapRef.current = 0;
      } else {
        lastTapRef.current = now;
      }
    }
  }

  const zoomed = transform.s > 1.01;

  return (
    <div className="bookzoom" onContextMenu={(e) => e.preventDefault()}>
      <div
        className="bookzoom__view"
        ref={viewRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        style={{ cursor: zoomed ? 'grab' : 'default' }}
      >
        <div
          className="bookzoom__content"
          ref={contentRef}
          style={{
            flexDirection: sideBySide ? 'row' : 'column',
            transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.s})`,
          }}
        >
          {pageNumbers.map((n) => {
            const src = hiRes.get(n) ?? lowRes?.get(n);
            return src ? (
              <img key={n} src={src} alt={`Page ${n}`} draggable={false} style={{ width: pageW }} />
            ) : (
              <div
                key={n}
                className="bookzoom__pending"
                style={{ width: pageW, height: Math.round(pageW * aspect) }}
              >
                Page {n}
              </div>
            );
          })}
        </div>
      </div>

      <div className="bookzoom__controls">
        <button type="button" className="bookreader__ctl bookreader__ctl--small" onClick={() => zoomToCentre(1 / 1.4)} disabled={transform.s <= MIN_SCALE} aria-label="Zoom out">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.6-3.6M8 11h6" />
          </svg>
        </button>
        <button type="button" className="bookzoom__level" onClick={reset} aria-label="Fit the page">
          {Math.round(transform.s * 100)}%
        </button>
        <button type="button" className="bookreader__ctl bookreader__ctl--small" onClick={() => zoomToCentre(1.4)} disabled={transform.s >= MAX_SCALE} aria-label="Zoom in">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.6-3.6M11 8v6M8 11h6" />
          </svg>
        </button>
      </div>

      <button type="button" className="bookreader__ctl bookreader__ctl--small bookzoom__close" onClick={onClose} aria-label="Back to the book">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>
  );
}
