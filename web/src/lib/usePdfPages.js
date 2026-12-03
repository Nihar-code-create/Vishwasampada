import { useEffect, useRef, useState } from 'react';

// How many rendered pages to hold at once. A flip only ever needs the
// four faces around the current leaf, so this is already generous — it
// exists so flipping back and forth over the same few spreads doesn't
// re-rasterise anything, not to hold a whole book in memory.
const MAX_CACHED = 24;

// Rasterising at exactly the on-screen size would re-render every page on
// each pixel of window resize, so the render width is snapped to a coarse
// step and only a crossing of one of those steps invalidates the cache.
const WIDTH_STEP = 240;
// Generous enough that a page still holds up several steps into the zoom
// view, which asks for the largest raster the cap allows.
const MAX_RENDER_WIDTH = 2400;

// How many pages may be in flight at once. Above ~4 the extra pages are
// only queueing behind the same pdf.js worker while holding their own
// full-size canvas, so this buys latency overlap without the memory
// spike of rasterising the whole look-ahead window simultaneously.
const FETCH_CONCURRENCY = 3;

export function renderWidthFor(cssWidth) {
  if (!cssWidth) return 0;
  const dpr = Math.min(typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1, 2);
  const wanted = Math.ceil((cssWidth * dpr) / WIDTH_STEP) * WIDTH_STEP;
  return Math.min(wanted, MAX_RENDER_WIDTH);
}

// Rasterises PDF pages to object URLs and hands back a Map the caller can
// read synchronously while rendering.
//
// Pages become <img> elements rather than live <canvas> elements on
// purpose: the book keeps several pages mounted at once and spins them in
// 3D, and a browser composites an image far more cheaply than a canvas
// it has to keep rasterised. It also means a page that has already been
// drawn survives being scrolled out of the flip window and back in.
//
// `wanted` is the set of page numbers the caller wants available now
// (the current spread plus its neighbours). Anything in it is rendered if
// it isn't already; anything outside it is eligible for eviction once the
// cache is over MAX_CACHED.
export function usePdfPages(doc, wanted, cssWidth, rotation = 0) {
  const [pages, setPages] = useState(() => new Map());
  const stateRef = useRef({ cache: new Map(), order: [], pending: new Map(), variant: '' });

  // One shared cleanup for both "the document changed" and "the reader
  // closed": every object URL this hook minted has to be revoked or the
  // blobs leak for the lifetime of the tab.
  useEffect(() => {
    const state = stateRef.current;
    return () => {
      for (const url of state.cache.values()) URL.revokeObjectURL(url);
      state.cache = new Map();
      state.order = [];
      state.pending = new Map();
      state.variant = '';
      setPages(new Map());
    };
  }, [doc]);

  const renderWidth = renderWidthFor(cssWidth);
  // Everything a cached bitmap depends on besides the page number. A
  // change to either makes every held page wrong, not merely stale.
  const variant = `${renderWidth}@${rotation}`;
  const key = wanted.join(',');

  useEffect(() => {
    if (!doc || !renderWidth) return undefined;
    const state = stateRef.current;
    let cancelled = false;

    // A resize past a width step (or a turn of the book) makes everything
    // cached wrong to keep, so it all goes and is redrawn. Pages still on
    // screen keep showing their old bitmap until the replacement arrives,
    // because React only swaps the Map afterwards.
    if (state.variant !== variant) {
      for (const url of state.cache.values()) URL.revokeObjectURL(url);
      state.cache = new Map();
      state.order = [];
      state.variant = variant;
    }

    const keep = new Set(wanted);
    // Publish anything a previous (cancelled) run finished but never got
    // to hand over.
    setPages((prev) => (sameKeys(prev, state.cache) ? prev : new Map(state.cache)));

    (async () => {
      // A render already in flight is awaited rather than skipped. Turning
      // pages quickly cancels this effect mid-page; if the next run simply
      // skipped what was still pending, that page would finish, be dropped
      // by the run that no longer owns it, and never be asked for again —
      // leaving a permanently blank leaf.
      //
      // `wanted` is in priority order (the leaf in hand first), and workers
      // pull from it in that order, so the pages being looked at still start
      // first — they simply no longer wait on each other. What this overlaps
      // is the range fetching inside rasterise(): the PDF is read from S3 a
      // chunk at a time over a link with real latency, and run end to end a
      // look-ahead of several pages spends most of its time with the network
      // idle, waiting. Rasterising is CPU-bound and single-threaded in
      // pdf.js's worker regardless, so this is about hiding round trips, not
      // drawing in parallel — hence a small pool rather than all at once.
      let next = 0;
      const worker = async () => {
        while (!cancelled) {
          const i = next++;
          if (i >= wanted.length) return;
          try {
            await ensure(state, doc, wanted[i], renderWidth, rotation, variant);
          } catch {
            // One unrenderable page shouldn't stop the rest of the book; it
            // just stays on its placeholder.
          }
          if (cancelled) return;
          evict(state, keep);
          setPages(new Map(state.cache));
        }
      };
      await Promise.all(
        Array.from({ length: Math.min(FETCH_CONCURRENCY, wanted.length) }, worker),
      );
    })();

    return () => {
      cancelled = true;
    };
    // `wanted` is an array rebuilt on every render, so it is depended on
    // through its joined `key` instead — same contents, stable identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, variant, key]);

  return pages;
}

// Renders page `n` at most once at a time, no matter how many effect runs
// ask for it, and leaves the result in the cache for whichever run is
// still alive to publish.
function ensure(state, doc, n, renderWidth, rotation, variant) {
  if (state.cache.has(n)) return Promise.resolve(state.cache.get(n));
  const existing = state.pending.get(n);
  if (existing) return existing;

  const promise = rasterise(doc, n, renderWidth, rotation)
    .then((url) => {
      if (!url) return null;
      // Size or rotation can change while a page is in flight; a result
      // drawn for a variant nobody wants any more is thrown away.
      if (state.variant !== variant || state.cache.has(n)) {
        URL.revokeObjectURL(url);
        return state.cache.get(n) ?? null;
      }
      state.cache.set(n, url);
      state.order.push(n);
      return url;
    })
    .finally(() => {
      state.pending.delete(n);
    });

  state.pending.set(n, promise);
  return promise;
}

function sameKeys(a, b) {
  if (a.size !== b.size) return false;
  for (const k of a.keys()) if (!b.has(k)) return false;
  return true;
}

function evict(state, keep) {
  while (state.cache.size > MAX_CACHED) {
    const oldest = state.order.findIndex((n) => !keep.has(n) && state.cache.has(n));
    if (oldest === -1) break;
    const n = state.order[oldest];
    state.order.splice(oldest, 1);
    URL.revokeObjectURL(state.cache.get(n));
    state.cache.delete(n);
  }
}

async function rasterise(doc, pageNumber, renderWidth, rotation) {
  const page = await doc.getPage(pageNumber);
  // Rotation is applied by pdf.js at raster time rather than by a CSS
  // transform afterwards, so a turned page is drawn at full resolution
  // for the shape it actually occupies instead of being a sideways
  // bitmap stretched to fit. It is added to whatever rotation the page
  // itself declares, so a PDF that is already sideways stays consistent.
  const spin = (((page.rotate + rotation) % 360) + 360) % 360;
  const unscaled = page.getViewport({ scale: 1, rotation: spin });
  const viewport = page.getViewport({ scale: renderWidth / unscaled.width, rotation: spin });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);

  // `canvas` (rather than `canvasContext`) is the supported form in
  // pdf.js 5+; passing the context instead is the deprecated path.
  await page.render({ canvas, viewport, background: '#ffffff' }).promise;

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.88));
  // Free the backing store immediately — Safari in particular is slow to
  // reclaim detached canvases, and a book can go through hundreds.
  canvas.width = 0;
  canvas.height = 0;
  page.cleanup();
  return blob ? URL.createObjectURL(blob) : null;
}
