import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { loadPdfjs, PDFJS_CMAP_URL, PDFJS_STANDARD_FONT_URL } from '../lib/pdfjs';
import { usePdfPages } from '../lib/usePdfPages';
import { loadReadingPage, saveReadingPage } from '../lib/readingProgress';
import BookZoomView from './BookZoomView';
import './BookReaderModal.css';

// Reads a book inside the page as an actual book: the cover is the book's
// own cover image, every leaf carries two pages of the uploaded PDF, and
// turning one is a real 3D flip you can drag.
//
// This replaces handing the signed S3 URL to window.open(), which bounced
// the reader into the browser's PDF viewer in another tab — away from the
// site, and with a Download button right there in the toolbar on a file
// people may have paid to read. Rasterising pages through pdf.js keeps
// the whole experience in-page and never gives the browser the PDF as a
// navigable document, which is the same reasoning as PDFViewerModal.js in
// the mobile app (a sufficiently determined reader can still screenshot
// page by page; that is as far as anything short of real DRM goes).
//
// Geometry and palette follow the Book Reader design mockup: a leaf
// hinged on its left edge over a 2200px perspective, with the closed book
// offset half a leaf so it sits centred and slides open into a full
// spread. Sizes are derived from the viewport and the PDF's own page
// aspect rather than fixed, so a landscape (slide-deck) PDF — which is
// what most of these books are, being PowerPoint exports — gets a
// landscape book instead of letterboxed pages.
const TURN_EASE = 'transform 0.95s cubic-bezier(0.2, 0.75, 0.25, 1)';
const SHIFT_EASE = 'transform 0.9s cubic-bezier(0.2, 0.75, 0.25, 1)';
const DRAG_COMMIT = 50; // px of horizontal drag that commits to a turn
const TAP_SLOP = 6; // under this it was a tap: turn toward the tapped half
const MIN_LEAF = 150;
// Only binds on a very wide screen: a page is normally limited by the
// stage's height instead. Sized so a book turned on its side still fills
// a laptop, which the old portrait-shaped cap left half empty.
const MAX_LEAF = 760;
const STAGE_PAD = 24;
// Room under the book for the swipe hint, so it never sits on a page.
const HINT_ROOM = 30;
// Below this the two pages of a spread would each be ~170px wide, which
// is not reading, so the book turns one page at a time instead.
const SINGLE_PAGE_BELOW = 700;
// Leaves are opaque and perfectly stacked, so everything behind the two
// facing ones is invisible. Mounting only a window around the current
// leaf keeps a 600-page book as cheap to turn as a 20-page one.
const LEAF_WINDOW = 3;
const DEFAULT_ASPECT = 540 / 380;
// How far ahead of the current leaf pages are rasterised. Reading only
// ever goes forwards, so the look-ahead is deliberately lopsided: four
// leaves on, one back.
const LOOK_AHEAD = 4;
const LOOK_BACK = 1;

export default function BookReaderModal({ book, onClose, onSwitchLanguage }) {
  const [doc, setDoc] = useState(null);
  const [numPages, setNumPages] = useState(0);
  const [pageAspect, setPageAspect] = useState(0);
  const [coverAspect, setCoverAspect] = useState(0);
  const [rotation, setRotation] = useState(0);
  const [progress, setProgress] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [turned, setTurned] = useState(0);
  const [drag, setDrag] = useState({ on: false, x0: 0, dx: 0 });
  const [stage, setStage] = useState({ w: 0, h: 0 });
  const [zoomed, setZoomed] = useState(false);
  const [retry, setRetry] = useState(0);

  const stageRef = useRef(null);
  const centreRef = useRef(0);
  // One restore per opening of a book, and only once the page count is
  // known — before that there is nothing to convert a saved page into.
  const restoredRef = useRef(false);

  const url = book?.url;

  // The edition actually on screen. Its cover and its blurb are what the
  // boards show, so switching language mid-read re-skins the book rather
  // than leaving the primary language's artwork wrapped around a
  // translation. Both fall back to the book's own.
  const activeLanguage = book?.activeLanguage ?? book?.language;
  const activeEdition = book?.editions?.find((e) => e.language === activeLanguage);
  const coverUrl = activeEdition?.coverUrl ?? book?.coverUrl;
  const description = activeEdition?.description ?? book?.description;

  useEffect(() => {
    if (!url) return undefined;
    let cancelled = false;
    let task = null;

    setDoc(null);
    setNumPages(0);
    setPageAspect(0);
    setProgress(0);
    setLoadError('');
    setTurned(0);
    setZoomed(false);
    restoredRef.current = false;

    (async () => {
      try {
        const pdfjs = await loadPdfjs();
        if (cancelled) return;
        task = pdfjs.getDocument({
          url,
          cMapUrl: PDFJS_CMAP_URL,
          cMapPacked: true,
          standardFontDataUrl: PDFJS_STANDARD_FONT_URL,
          // Fetch the file in ranges, as pages are actually reached,
          // instead of pulling all 35 MB down before the first page can
          // be drawn. pdf.js needs only the trailer and the first page's
          // objects to open a book, so this is the difference between a
          // reader that appears at once and one that waits on the whole
          // download.
          //
          // Both flags are needed: disableAutoFetch stops it from
          // speculatively pulling the rest in the background, and
          // disableStream stops it from simply running the initial
          // full-file GET to completion — with streaming left on it
          // never switches to ranges at all. If the response doesn't
          // advertise byte ranges pdf.js falls back to one plain fetch,
          // which is what it did before either flag existed.
          //
          // On S3 that advertisement only reaches the browser if the
          // bucket's CORS rule lists Accept-Ranges (and Content-Range)
          // under ExposeHeaders; without it this quietly degrades to the
          // single download rather than breaking.
          disableAutoFetch: true,
          disableStream: true,
          // 256 KB rather than pdf.js's 64 KB default. The bucket is in
          // eu-north-1 and a reader in India is ~220 ms away, so what
          // bounds a page's arrival is the number of round trips, not
          // bandwidth: at 64 KB a page wanting 1 MB of objects costs 16
          // of them, i.e. seconds of pure latency. Four times the chunk
          // is a quarter of the trips, and still nowhere near pulling
          // the whole file down the way no range support at all would.
          rangeChunkSize: 1 << 18,
        });
        task.onProgress = ({ loaded, total }) => {
          if (!cancelled && total) setProgress(Math.min(1, loaded / total));
        };
        const pdf = await task.promise;
        if (cancelled) return;
        // The book's proportions come from its first page, so a slide
        // deck exported to PDF doesn't get squeezed into a portrait page
        // and a tall paperback doesn't get stranded in a wide one.
        const first = await pdf.getPage(1);
        const view = first.getViewport({ scale: 1 });
        first.cleanup();
        if (cancelled) return;
        setPageAspect(view.width > 0 ? view.height / view.width : DEFAULT_ASPECT);
        setNumPages(pdf.numPages);
        setDoc(pdf);
      } catch (err) {
        // pdf.js words its own failures usefully ("Invalid PDF structure",
        // "Missing PDF"); anything else here is the fetch itself failing,
        // where its message ("Failed to fetch") tells a reader nothing.
        if (!cancelled) {
          setLoadError(
            err?.name?.endsWith('Exception')
              ? err.message
              : 'Could not load this book. Check your connection and try again.'
          );
        }
      }
    })();

    return () => {
      cancelled = true;
      // Always the loading task, never the document: PDFDocumentProxy
      // has had no destroy() of its own since pdf.js 5, and destroying
      // the task tears the document down with it. The try/catch is not
      // belt and braces — an exception thrown from an effect cleanup
      // unmounts the entire React tree, not just this component, which
      // is exactly how a closed book used to leave a blank page behind.
      try {
        task?.destroy?.();
      } catch {
        // Nothing useful to do; the page is being torn down anyway.
      }
    };
  }, [url, retry]);

  // The closed book is on screen before pdf.js has even been fetched, so
  // its proportions come from the cover image until the first page can
  // speak for itself.
  useEffect(() => {
    if (!coverUrl) return undefined;
    let cancelled = false;
    const image = new Image();
    image.onload = () => {
      if (!cancelled && image.naturalWidth > 0) {
        setCoverAspect(image.naturalHeight / image.naturalWidth);
      }
    };
    image.src = coverUrl;
    return () => {
      cancelled = true;
    };
  }, [coverUrl]);

  // Turning the book sideways swaps which way it is taller — a landscape
  // slide deck read upright on a phone, or a portrait book turned to fill
  // a laptop screen.
  const sideways = rotation % 180 !== 0;
  const upright = pageAspect || coverAspect || DEFAULT_ASPECT;
  const aspect = sideways ? 1 / upright : upright;

  // On a phone the book carries one page per leaf and is framed on that
  // page alone, so a turn moves one page rather than two; everywhere else
  // it is the real two-page spread the design calls for.
  const single = stage.w > 0 && stage.w < SINGLE_PAGE_BELOW;
  const perLeaf = single ? 1 : 2;

  // Leaf 0 is the cover (its back is the front endpaper), the last leaf is
  // the back cover (its front is the rear endpaper), and every leaf
  // between carries pages. An odd page count just leaves the final verso
  // blank, exactly as a printed book would.
  //
  // Until the document is open there is exactly one leaf — the cover —
  // which is enough to put the book on screen immediately, and `maxTurn`
  // holds it closed until there is something behind it to turn to.
  const opening = !doc && !loadError;
  const leafCount = numPages > 0 ? Math.ceil(numPages / perLeaf) + 2 : 1;
  const maxTurn = opening ? 0 : leafCount;
  const t = Math.max(0, Math.min(maxTurn, turned));

  const go = useCallback(
    (next) => {
      setTurned(Math.max(0, Math.min(maxTurn, next)));
      setDrag({ on: false, x0: 0, dx: 0 });
    },
    [maxTurn]
  );

  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') {
        if (zoomed) setZoomed(false);
        else onClose();
        return;
      }
      if (zoomed) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') go(t + 1);
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(t - 1);
      else if (e.key === 'Home') go(0);
      else if (e.key === 'End') go(maxTurn);
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [go, t, maxTurn, onClose, zoomed]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const measure = () => setStage({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const leafW = useMemo(() => {
    if (!stage.w || !stage.h) return 0;
    // A single page gets the whole stage width; a spread gets half of it.
    const byWidth = single ? stage.w : (stage.w - STAGE_PAD * 2) / 2;
    const byHeight = (stage.h - STAGE_PAD * 2 - HINT_ROOM) / aspect;
    return Math.max(MIN_LEAF, Math.min(MAX_LEAF, Math.floor(Math.min(byWidth, byHeight))));
  }, [stage.w, stage.h, aspect, single]);
  const leafH = Math.round(leafW * aspect);

  // Pick up where this book was put down. The bookmark is a page number,
  // so it has to be turned back into a leaf index for whichever layout
  // is in force now — which is also why this waits for `single` to have
  // been decided by a measured stage rather than running the moment the
  // document opens.
  useEffect(() => {
    if (restoredRef.current || numPages < 1 || !stage.w) return;
    restoredRef.current = true;
    const page = loadReadingPage(book?.id);
    if (page >= 1 && page <= numPages) setTurned(leafForPage(page, perLeaf));
  }, [numPages, stage.w, perLeaf, book?.id]);

  // Saved on every turn rather than only on close, so a closed tab, a
  // reload or a crash all leave the bookmark where the reader actually
  // was. `openPages` is computed below from this same `t`.
  useEffect(() => {
    if (!restoredRef.current || numPages < 1) return;
    const first = (single ? [t] : [2 * t - 2, 2 * t - 1]).find((n) => n >= 1 && n <= numPages);
    // The cover and the back board are not pages: landing on either
    // clears the bookmark rather than recording a position that would
    // reopen the book closed.
    saveReadingPage(book?.id, first ?? 0);
  }, [t, single, numPages, book?.id]);

  // Which pages to have ready, in the order a reader will reach them:
  // the leaf in hand, then the ones ahead of it, then the one behind. At
  // the cover that is the first four to eight pages, which is all it
  // takes to start reading — the rest are rasterised as the book is
  // turned, never in one go up front.
  const wanted = useMemo(() => {
    if (numPages < 1) return [];
    const order = [];
    for (let d = 0; d <= LOOK_AHEAD; d++) order.push(t + d);
    for (let d = 1; d <= LOOK_BACK; d++) order.push(t - d);

    const seen = new Set();
    for (const i of order) {
      if (i < 1 || i > leafCount - 2) continue;
      for (const n of facePages(i, perLeaf)) {
        if (n >= 1 && n <= numPages) seen.add(n);
      }
    }
    return [...seen];
  }, [t, leafCount, numPages, perLeaf]);

  const pages = usePdfPages(doc, wanted, leafW, rotation);

  // The book goes up as soon as there is a stage to put it on; the cover
  // needs no PDF, and the pages behind it arrive while it is being read.
  const ready = leafW > 0;

  // The active leaf is the one under the finger: it tracks the drag
  // directly (no transition) while every other leaf eases into place.
  let active = -1;
  let activeAngle = 0;
  if (drag.on && leafW > 0) {
    if (drag.dx < 0 && t < maxTurn) {
      active = t;
      activeAngle = -Math.min(180, (-drag.dx / (leafW * 1.1)) * 180);
    } else if (drag.dx > 0 && t > 0) {
      active = t - 1;
      activeAngle = -180 + Math.min(180, (drag.dx / (leafW * 1.1)) * 180);
    }
  }

  // The book box is two leaves wide with the live leaf in its right half,
  // so it has to slide for whatever is being read to sit centred: half a
  // leaf to the left for a closed cover (and permanently in single-page
  // mode, which is always framed on one leaf), half a leaf to the right
  // once every leaf has turned and only the back board is left.
  let shift = 0;
  if (single) {
    shift = t === leafCount && active !== leafCount - 1 ? leafW / 2 : -leafW / 2;
  } else {
    if (t === 0 && active !== 0) shift = -leafW / 2;
    if (t === leafCount && active !== leafCount - 1) shift = leafW / 2;
  }

  const atStart = t === 0;
  const atEnd = t === maxTurn;

  function onPointerDown(e) {
    if (e.button != null && e.button !== 0) return;
    const el = e.currentTarget;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // Safari throws for a pointer that has already been released.
    }
    const rect = el.getBoundingClientRect();
    centreRef.current = rect.left + rect.width / 2;
    setDrag({ on: true, x0: e.clientX, dx: 0 });
  }

  function onPointerMove(e) {
    setDrag((d) => (d.on ? { ...d, dx: e.clientX - d.x0 } : d));
  }

  function onPointerUp(e) {
    if (!drag.on) return;
    const { dx } = drag;
    if (Math.abs(dx) < TAP_SLOP) go(e.clientX >= centreRef.current ? t + 1 : t - 1);
    else if (dx < -DRAG_COMMIT) go(t + 1);
    else if (dx > DRAG_COMMIT) go(t - 1);
    else setDrag({ on: false, x0: 0, dx: 0 });
  }

  function seek(e) {
    if (!maxTurn) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const fraction = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    go(Math.round(fraction * maxTurn));
  }

  if (!book) return null;

  // What is face-up right now: the verso of the last leaf turned and the
  // recto of the next one, or the single page in single-page mode.
  const openPages = single ? [t] : [2 * t - 2, 2 * t - 1];
  const spreadPages = openPages.filter((n) => n >= 1 && n <= numPages);

  return createPortal(
    <div className="bookreader" role="dialog" aria-modal="true" aria-label={`Reading ${book.title}`}>
      <div className="bookreader__glow" aria-hidden="true" />

      <header className="bookreader__bar">
        <div className="bookreader__brand">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M2 5c3-1 7-1 10 1 3-2 7-2 10-1v14c-3-1-7-1-10 1-3-2-7-2-10-1z" />
            <path d="M12 6v14" />
          </svg>
          <span>Vishwasampada Library</span>
        </div>

        <div className="bookreader__titles">
          <span className="bookreader__title">{book.title}</span>
          {!!activeLanguage && <span className="bookreader__subtitle">{activeLanguage}</span>}
        </div>

        <div className="bookreader__bar-end">
          <span className="bookreader__pill">
            {opening ? 'Opening…' : spreadLabel(t, leafCount, numPages, spreadPages)}
          </span>
          {/* Only for books that actually have more than one edition — a
              one-language book gets no control at all rather than a select
              with a single option in it. */}
          {book?.languages?.length > 1 && (
            <select
              className="bookreader__lang"
              value={activeLanguage}
              onChange={(e) => onSwitchLanguage?.(e.target.value)}
              aria-label="Reading language"
              title="Reading language"
            >
              {book.languages.map((l) => (
                <option key={l} value={l}>{l}</option>
              ))}
            </select>
          )}
          <button
            type="button"
            className="bookreader__ctl bookreader__ctl--small"
            onClick={() => setRotation((r) => (r + 90) % 360)}
            aria-label={`Rotate the book (currently ${rotation}°)`}
            title="Rotate"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 10a8 8 0 1 1 1.6 5" />
              <path d="M4 5v5h5" />
            </svg>
          </button>
          <button
            type="button"
            className="bookreader__ctl bookreader__ctl--small"
            onClick={() => setZoomed(true)}
            disabled={spreadPages.length === 0}
            aria-label="Zoom into these pages"
            title="Zoom"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.6-3.6M11 8v6M8 11h6" />
            </svg>
          </button>
          <button type="button" className="bookreader__ctl bookreader__ctl--small" onClick={onClose} aria-label="Close the book">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
      </header>

      <main className="bookreader__stage" ref={stageRef}>
        {!!loadError && (
          <div className="bookreader__status">
            <p className="bookreader__error">{loadError}</p>
            <div className="bookreader__status-actions">
              <button type="button" className="bookreader__retry" onClick={() => setRetry((n) => n + 1)}>
                Try again
              </button>
              <button type="button" className="bookreader__retry" onClick={onClose}>
                Close
              </button>
            </div>
          </div>
        )}


        {ready && (
          <>
            <div
              className="bookreader__shadow"
              aria-hidden="true"
              style={{
                width: single || atStart || atEnd ? leafW * 1.1 : leafW * 2.16,
                height: Math.max(36, leafH * 0.11),
                marginTop: leafH / 2 - 20,
              }}
            />

            {/* In single-page mode only the right half of the book box
                is the page being read, so the clip hides the turned
                leaves stacked to its left. Its vertical padding (undone
                by an equal negative margin) is what still lets a leaf
                lifted by the perspective bleed above and below. */}
            <div
              className="bookreader__clip"
              style={{ width: single ? leafW : leafW * 2, height: leafH, overflow: single ? 'hidden' : 'visible' }}
            >
              <div
                className="bookreader__perspective"
                style={{ width: leafW * 2, height: leafH, left: single ? -leafW / 2 : 0 }}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={() => setDrag({ on: false, x0: 0, dx: 0 })}
                onContextMenu={(e) => e.preventDefault()}
              >
                <div className="bookreader__book" style={{ transform: `translateX(${shift}px)`, transition: SHIFT_EASE }}>
                  {leafWindow(t, leafCount).map((i) => {
                  const isActive = i === active;
                  const angle = isActive ? activeAngle : i < t ? -180 : 0;
                  const z = isActive ? 200 : i < t ? i + 1 : leafCount - i;
                  // Darkest when the leaf is edge-on, gone once it lies flat.
                  const shade = (Math.sin((Math.abs(angle) / 180) * Math.PI) * 0.35).toFixed(3);
                  return (
                    <div
                      key={i}
                      className="bookreader__leaf"
                      style={{
                        left: leafW,
                        width: leafW,
                        height: leafH,
                        transform: `rotateY(${angle}deg)`,
                        zIndex: z,
                        transition: isActive ? 'none' : TURN_EASE,
                      }}
                    >
                      <div className="bookreader__face bookreader__face--front">
                        {renderFace(i, 'front', { book, coverUrl, description, activeLanguage, leafCount, numPages, pages, perLeaf, rotation, leafW, leafH })}
                        <span
                          className="bookreader__shade"
                          aria-hidden="true"
                          style={{ background: `linear-gradient(90deg, rgba(0,0,0,${shade}), rgba(0,0,0,0) 70%)` }}
                        />
                      </div>
                      <div className="bookreader__face bookreader__face--back">
                        {renderFace(i, 'back', { book, coverUrl, description, activeLanguage, leafCount, numPages, pages, perLeaf, rotation, leafW, leafH })}
                        <span
                          className="bookreader__shade"
                          aria-hidden="true"
                          style={{ background: `linear-gradient(270deg, rgba(0,0,0,${shade}), rgba(0,0,0,0) 70%)` }}
                        />
                      </div>
                    </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* While the cover is up and the pages behind it are still
                being fetched, this is the only thing that moves. */}
            {opening && (
              <div className="bookreader__opening">
                <span className="bookreader__spinner" aria-hidden="true" />
                {progress > 0 ? `Fetching pages… ${Math.round(progress * 100)}%` : 'Fetching pages…'}
              </div>
            )}

            <div className="bookreader__hint" style={{ opacity: !opening && atStart && !drag.on ? 1 : 0 }} aria-hidden="true">
              <svg className="bookreader__nudge" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d="M19 12H5M11 6l-6 6 6 6" />
              </svg>
              Slide the cover left to open
            </div>
          </>
        )}
      </main>

      <footer className="bookreader__controls">
        <button type="button" className="bookreader__ctl" onClick={() => go(t - 1)} disabled={!ready || atStart} aria-label="Previous page">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 6l-6 6 6 6" />
          </svg>
        </button>

        <div className="bookreader__progress">
          <div className="bookreader__track" onClick={seek} role="presentation">
            <div className="bookreader__fill" style={{ width: maxTurn ? `${(t / maxTurn) * 100}%` : '0%' }} />
          </div>
          {!opening && leafCount <= 24 && (
            <div className="bookreader__dots" role="group" aria-label="Jump to spread">
              {Array.from({ length: leafCount + 1 }, (_, i) => (
                <button
                  key={i}
                  type="button"
                  className="bookreader__dot"
                  onClick={() => go(i)}
                  aria-label={i === 0 ? 'Front cover' : i === leafCount ? 'Back cover' : `Spread ${i}`}
                >
                  <span className={`bookreader__dot-mark${i === t ? ' is-current' : i < t ? ' is-read' : ''}`} />
                </button>
              ))}
            </div>
          )}
        </div>

        <button type="button" className="bookreader__ctl bookreader__ctl--primary" onClick={() => go(t + 1)} disabled={!ready || atEnd} aria-label="Next page">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 6l6 6-6 6" />
          </svg>
        </button>
      </footer>

      {/* Reading close up: the same pages, rasterised large, on a
          surface where a drag pans instead of turning a leaf. */}
      {zoomed && (
        <BookZoomView
          doc={doc}
          pageNumbers={spreadPages}
          lowRes={pages}
          rotation={rotation}
          aspect={aspect}
          onClose={() => setZoomed(false)}
        />
      )}
    </div>,
    document.body
  );
}

// The leaf a given page is face-up on. With one page to a leaf that is
// the page number itself; with two, pages 2t-2 and 2t-1 share leaf t, so
// both 1 and 2 land on 1 and 2 respectively, 3 and 4 on 2 and 3, and so
// on — floor(n/2) + 1.
function leafForPage(page, perLeaf) {
  return perLeaf === 1 ? page : Math.floor(page / 2) + 1;
}

function leafWindow(t, leafCount) {
  const from = Math.max(0, t - LEAF_WINDOW);
  const to = Math.min(leafCount - 1, t + LEAF_WINDOW);
  const out = [];
  for (let i = from; i <= to; i++) out.push(i);
  return out;
}

// Which PDF pages sit on leaf `i`. With two pages to a leaf it is the
// printed recto/verso pair; with one, the verso is left blank so that a
// turn advances by a single page rather than skipping every even one.
function facePages(i, perLeaf) {
  return perLeaf === 1 ? [i] : [2 * i - 1, 2 * i];
}

function spreadLabel(t, leafCount, numPages, openPages) {
  if (t <= 0) return 'Front cover';
  if (t >= leafCount) return 'Back cover';
  if (openPages.length === 2) return `Pages ${openPages[0]}–${openPages[1]} of ${numPages}`;
  if (openPages.length === 1) return `Page ${openPages[0]} of ${numPages}`;
  return 'End of the book';
}

function renderFace(i, side, { book, coverUrl, description, activeLanguage, leafCount, numPages, pages, perLeaf, rotation, leafW, leafH }) {
  const isFirst = i === 0;
  const isLast = i === leafCount - 1;

  if (isFirst && side === 'front') {
    return <FrontCover book={book} coverUrl={coverUrl} language={activeLanguage} rotation={rotation} leafW={leafW} leafH={leafH} />;
  }
  if (isLast && side === 'back') return <BackCover description={description} />;
  // The insides of the two cover boards: plain endpapers, as in a bound book.
  if (isFirst || isLast) return <div className={`bookreader__endpaper bookreader__endpaper--${side}`} />;

  const [front, back] = facePages(i, perLeaf);
  const n = side === 'front' ? front : back;
  const exists = n != null && n <= numPages;
  return <Page n={n} url={exists ? pages.get(n) : null} blank={!exists} side={side} />;
}

function Page({ n, url, blank, side }) {
  return (
    <div className={`bookreader__page bookreader__page--${side}`}>
      {url ? <img src={url} alt={`Page ${n}`} draggable={false} /> : !blank && <span className="bookreader__pagenum">{n}</span>}
    </div>
  );
}

// `coverUrl` and `language` describe the edition being read, not
// necessarily the book's primary one — see activeEdition above.
function FrontCover({ book, coverUrl, language, rotation, leafW, leafH }) {
  // The uploaded cover is the cover — the drawn one below is only for the
  // books that predate cover_key being required.
  if (coverUrl) {
    // Turning the book turns its cover with it. The board is already the
    // rotated shape, so a quarter turn means laying the image out at the
    // board's other two dimensions before spinning it back over them.
    const quarter = rotation % 180 !== 0;
    const style = quarter
      ? {
          position: 'absolute',
          left: '50%',
          top: '50%',
          width: leafH,
          height: leafW,
          transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
        }
      : { transform: `rotate(${rotation}deg)` };
    return (
      <div className="bookreader__cover bookreader__cover--art">
        <img src={coverUrl} alt={`${book.title} cover`} draggable={false} style={style} />
        <span className="bookreader__cover-hinge" aria-hidden="true" />
      </div>
    );
  }
  return (
    <div className="bookreader__cover">
      <span className="bookreader__cover-rule" aria-hidden="true" />
      <span className="bookreader__cover-rule bookreader__cover-rule--inner" aria-hidden="true" />
      <svg width="64" height="64" viewBox="0 0 64 64" fill="none" stroke="#D9B56A" strokeWidth="1.4" aria-hidden="true">
        <circle cx="32" cy="32" r="30" />
        <path d="M32 12c6 8 6 18 0 26c-6-8-6-18 0-26z" />
        <path d="M14 30c10 0 15 6 18 12c-8 2-15-3-18-12z" />
        <path d="M50 30c-10 0-15 6-18 12c8 2 15-3 18-12z" />
        <path d="M18 48h28" />
      </svg>
      <div className="bookreader__cover-title">{book.title}</div>
      <span className="bookreader__cover-divider" aria-hidden="true" />
      {!!language && <div className="bookreader__cover-byline">{language}</div>}
      <div className="bookreader__cover-mark">Vishwasampada</div>
    </div>
  );
}

// The blurb of the edition being read, so the back board is in the same
// language as everything in front of it.
function BackCover({ description }) {
  return (
    <div className="bookreader__backcover">
      <span className="bookreader__cover-rule bookreader__cover-rule--back" aria-hidden="true" />
      {!!description && <p>{description}</p>}
      <div className="bookreader__backcover-mark">Vishwasampada</div>
    </div>
  );
}
