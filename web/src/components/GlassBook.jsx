import * as React from 'react';
import { ArtCanvas, fanSlot, hashString, rng } from './GlassArt';

// GlassBook — the same liquid-glass "card" mechanism as GlassFolder (same
// back-panel generated art, same frosted-glass cover, same hover-peek /
// click-to-open interaction, same outside-click-closes behavior), reskinned
// as a book instead of a folder and with its reveal axis rotated 90°: a
// folder's contents lift UP from behind its front flap; a book's covers
// slide RIGHT from behind its front cover, as if being fanned out from a
// spine on the right edge. Deliberately simpler than GlassFolder's SVG
// tab-notch shape — a book's cover is just a plain rounded rectangle, no
// notch needed.
//
// Used on the Home page beside the "Images" folder (see Home.jsx): its
// back panel reuses the same clayRough art recipe, its covers are the
// site's real book thumbnails, and opening it navigates to /books after
// the covers fan out.

// Width-only constants (BW/HEADROOM/EXPOSED_W/BOOK_W) — narrower than the
// first pass, at the same proportions, since the card read as too wide
// once its height was matched to the Images folder (see Home.jsx, which
// drives `height` and therefore the px scale `k` off BH alone — none of
// these affect that, so they're safe to tune independently).
const BW = 230;
const BH = 220;
const HEADROOM = 58; // room to the RIGHT of the book for covers to slide into
const EXPOSED_W = 70; // sliver of the back panel always visible, on the right
const COVER_W = BW - EXPOSED_W; // the frosted cover covers x: 0..COVER_W, hinged at x=0
const BOOK_W = 90;
const BOOK_H = 172;
const MAX_VISIBLE = 4;

export default function GlassBook({
  label = 'Books',
  meta,
  tone = 'dark',
  art = 'clayRough',
  seed = 9,
  books = [],
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  width = 260,
  height,
  appear = true,
  appearDelay = 0,
  className,
  style,
}) {
  const rootRef = React.useRef(null);
  const hitRef = React.useRef(null);

  const [openState, setOpenState] = React.useState(defaultOpen);
  const open = openProp ?? openState;
  const setOpen = React.useCallback(
    (next) => {
      if (openProp === undefined) setOpenState(next);
      onOpenChange?.(next);
    },
    [openProp, onOpenChange]
  );
  const [entered, setEntered] = React.useState(!appear);

  // GlassFolder and GlassBook have very different native aspect ratios
  // (the folder is near-square once its headroom is counted; a book is
  // wide and short), so matching their on-page HEIGHT — as asked, to sit
  // level in a row beside the folder — means scaling off height instead
  // of width when a `height` is given, letting width fall out of the
  // aspect ratio rather than the other way around.
  const k = height != null ? height / BH : width / BW;
  const density = Math.min(1.5, Math.max(1, typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1)) * k;

  // Entrance: assemble the first time it's on screen (mirrors GlassFolder).
  React.useEffect(() => {
    if (!appear) return undefined;
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setEntered(true);
      return undefined;
    }
    let t = 0;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        t = window.setTimeout(() => setEntered(true), appearDelay);
      },
      { threshold: 0.25 }
    );
    io.observe(el);
    return () => {
      io.disconnect();
      window.clearTimeout(t);
    };
  }, [appear, appearDelay]);

  // Pointer-driven light/parallax (mirrors GlassFolder).
  React.useEffect(() => {
    const el = rootRef.current;
    if (!el) return undefined;
    let raf = 0;
    let px = 0;
    let py = 0;
    const write = () => {
      raf = 0;
      el.style.setProperty('--gb-px', px.toFixed(3));
      el.style.setProperty('--gb-py', py.toFixed(3));
    };
    const move = (e) => {
      if (e.pointerType === 'touch') return;
      const r = el.getBoundingClientRect();
      px = ((e.clientX - r.left) / r.width) * 2 - 1;
      py = ((e.clientY - r.top) / r.height) * 2 - 1;
      if (!raf) raf = requestAnimationFrame(write);
    };
    const leave = () => {
      px = 0;
      py = 0;
      if (!raf) raf = requestAnimationFrame(write);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    return () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', leave);
      cancelAnimationFrame(raf);
    };
  }, []);

  // Escape and a press outside close it — same as GlassFolder. Note this
  // only closes the *card's own* open state; whoever owns the actual
  // "navigate to /books" handoff (Home.jsx) should treat opening, not
  // closing, as the signal to act, same reasoning as the Images folder.
  React.useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        hitRef.current?.focus();
      }
    };
    const onDown = (e) => {
      if (!rootRef.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open, setOpen]);

  const visible = books.slice(0, MAX_VISIBLE);
  const count = books.length;
  const metaLine = meta ?? count + (count === 1 ? ' book' : ' books');

  return (
    <div
      ref={rootRef}
      className={`gb-root${className ? ` ${className}` : ''}`}
      data-tone={tone}
      data-open={open || undefined}
      data-entered={entered || undefined}
      style={{ width: (BW + HEADROOM) * k, height: height ?? BH * k, ...style }}
    >
      <style>{GB_CSS}</style>
      <div className="gb-stage" style={{ transform: `scale(${k})` }}>
        <div className="gb-tilt">
          <div className="gb-shadow" aria-hidden="true" />

          <div className="gb-back" aria-hidden="true">
            {art !== 'none' && (
              <ArtCanvas className="gb-art" art={art} seed={seed} w={BW + 24} h={BH + 24} density={density} priority={0} />
            )}
            <div className="gb-back-sheen" />
          </div>
          <div className="gb-spine" aria-hidden="true" />

          <div className="gb-books" role="list" aria-label={`${label} contents`}>
            {visible.map((book, v) => {
              const slot = fanSlot(v, visible.length);
              const jitter = rng(hashString(book.id ?? String(v)) + v);
              return (
                <div key={book.id ?? v} role="listitem" className="gb-book-slot">
                  <div
                    className="gb-book"
                    style={{
                      '--gb-slot': slot,
                      '--gb-depth': visible.length - 1 - v,
                      '--gb-jy': `${((jitter() - 0.5) * 10).toFixed(2)}px`,
                      '--gb-jr': `${((jitter() - 0.5) * 3.2).toFixed(2)}deg`,
                      zIndex: v + 1,
                    }}
                  >
                    {book.coverUrl && <img className="gb-book-art" src={book.coverUrl} alt="" draggable={false} loading="lazy" decoding="async" />}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="gb-cover">
            <div className="gb-tint" aria-hidden="true" />
            <div className="gb-spec" aria-hidden="true" />
            <button
              ref={hitRef}
              type="button"
              className="gb-hit"
              aria-expanded={open}
              aria-label={`${open ? 'Close' : 'Open'} ${label}, ${count} ${count === 1 ? 'book' : 'books'}`}
              onClick={() => setOpen(!open)}
            />
            <div className="gb-label">
              <span className="gb-title">{label}</span>
              <span className="gb-meta" key={metaLine}>
                {metaLine}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const GB_CSS = `
.gb-root {
  --gb-px: 0;
  --gb-py: 0;
  --gb-ease: cubic-bezier(.2, .8, .2, 1);
  --gb-spring: cubic-bezier(.34, 1.36, .5, 1);
  --gb-hinge: 0deg;
  --gb-lift: -23px;
  --gb-spread: 0px;
  --gb-fan: 0deg;
  --gb-stack: 5px;
  --gb-ink: #f5f5f7;
  --gb-ink-soft: rgba(245, 245, 247, .58);
  position: relative;
  display: inline-block;
  flex: none;
  vertical-align: top;
  font-family: ui-sans-serif, system-ui, -apple-system, "SF Pro Text", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  -webkit-font-smoothing: antialiased;
  -webkit-tap-highlight-color: transparent;
  isolation: isolate;
}
.gb-root[data-tone="light"] { --gb-ink: #141416; --gb-ink-soft: rgba(20, 20, 22, .55); }
.gb-root:hover, .gb-root:focus-within { --gb-hinge: 12deg; --gb-lift: 31px; --gb-spread: 8px; --gb-fan: 2deg; --gb-stack: 9px; }
.gb-root[data-open] { --gb-hinge: 26deg; --gb-lift: 84px; --gb-spread: 26px; --gb-fan: 6deg; --gb-stack: 20px; }

.gb-stage {
  position: absolute;
  left: 0;
  top: 0;
  width: ${BW}px;
  height: ${BH}px;
  transform-origin: 0 0;
}
.gb-tilt {
  position: absolute;
  inset: 0;
  transform: perspective(1400px) rotateX(calc(var(--gb-py) * -3deg)) rotateY(calc(var(--gb-px) * 4deg));
  transition: transform .9s var(--gb-ease);
}

.gb-shadow {
  position: absolute;
  top: 18px;
  bottom: 18px;
  left: -6px;
  width: 60px;
  border-radius: 40px;
  background: rgba(16, 18, 24, .34);
  filter: blur(22px);
  transform: translateY(calc(var(--gb-py) * -8px));
  transition: transform .9s var(--gb-ease), opacity .9s var(--gb-ease);
}

.gb-back {
  position: absolute;
  inset: 0;
  overflow: hidden;
  border-radius: 20px;
  background: linear-gradient(180deg, #2a2a2e 0%, #121214 100%);
}
.gb-art {
  position: absolute;
  left: -12px;
  top: -12px;
  max-width: none;
  object-fit: cover;
  transform: translate(calc(var(--gb-px) * -7px), calc(var(--gb-py) * -6px)) scale(1.02);
  transition: transform 1.1s var(--gb-ease), opacity 1.2s var(--gb-ease), filter 1.2s var(--gb-ease);
}
canvas.gb-art { opacity: 0; filter: blur(14px) saturate(.6); }
canvas.gb-art[data-ready] { opacity: 1; filter: none; }
.gb-back-sheen {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(180deg, rgba(255, 255, 255, .18) 0%, rgba(255, 255, 255, 0) 24%),
    radial-gradient(120% 80% at 90% 0%, rgba(255, 255, 255, .14), rgba(255, 255, 255, 0) 60%);
  pointer-events: none;
}

.gb-spine {
  position: absolute;
  right: 0;
  top: 0;
  bottom: 0;
  width: 16px;
  border-radius: 0 20px 20px 0;
  background: linear-gradient(to left, rgba(0, 0, 0, .5), rgba(0, 0, 0, 0));
  box-shadow: inset 1px 0 0 rgba(255, 255, 255, .1);
  pointer-events: none;
}

/* ---- books (the "files") --------------------------------------------- */
.gb-books {
  position: absolute;
  inset: 0;
  z-index: 5;
  pointer-events: none;
  /* nothing hangs out past the book's own left edge (the hinge side),
     however far the stack fans right */
  clip-path: inset(-400px -400px -400px 10px);
}
.gb-book-slot { display: contents; }
.gb-book {
  box-sizing: border-box;
  position: absolute;
  left: ${(COVER_W - BOOK_W) / 2}px;
  top: ${(BH - BOOK_H) / 2}px;
  width: ${BOOK_W}px;
  height: ${BOOK_H}px;
  border-radius: 8px;
  overflow: hidden;
  background: linear-gradient(180deg, #2c2c30 0%, #1c1c1f 100%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, .14),
    0 0 0 .5px rgba(255, 255, 255, .08),
    0 12px 28px -8px rgba(0, 0, 0, .7);
  transform-origin: 0% 50%;
  transform:
    translate(calc(var(--gb-lift) + var(--gb-depth) * var(--gb-stack)), calc(var(--gb-jy) + var(--gb-slot) * var(--gb-spread)))
    rotate(calc(var(--gb-jr) + var(--gb-slot) * var(--gb-fan)));
  transition:
    transform .75s var(--gb-spring) calc(var(--gb-depth) * 40ms),
    box-shadow .4s var(--gb-ease),
    translate .75s var(--gb-spring) calc(.18s + var(--gb-depth) * 90ms),
    opacity .55s var(--gb-ease) calc(.18s + var(--gb-depth) * 90ms);
}
.gb-root[data-open] .gb-book:hover {
  transform:
    translate(calc(var(--gb-lift) + var(--gb-depth) * var(--gb-stack) + 16px), calc(var(--gb-jy) + var(--gb-slot) * var(--gb-spread)))
    rotate(calc(var(--gb-slot) * var(--gb-fan) * .6));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, .2), 0 0 0 .5px rgba(255, 255, 255, .12), 0 22px 40px -12px rgba(0, 0, 0, .8);
}
.gb-book-art {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* ---- front cover (the glass) ------------------------------------------ */
.gb-cover {
  position: absolute;
  left: 0;
  top: 0;
  width: ${COVER_W}px;
  height: ${BH}px;
  z-index: 10;
  border-radius: 20px;
  overflow: hidden;
  -webkit-backdrop-filter: blur(22px) saturate(1.5);
  backdrop-filter: blur(22px) saturate(1.5);
  box-shadow: 0 0 0 1px rgba(255, 255, 255, .08);
  transform-origin: 0% 50%;
  transform: perspective(760px) rotateY(var(--gb-hinge));
  transition: transform .8s var(--gb-spring), translate .75s var(--gb-ease) .42s, opacity .6s var(--gb-ease) .42s;
}
.gb-tint {
  position: absolute;
  inset: 0;
  background: linear-gradient(90deg, rgba(18, 18, 20, .18) 0%, rgba(14, 14, 16, .62) 42%, rgba(8, 8, 10, .94) 100%);
}
.gb-spec {
  position: absolute;
  inset: 0;
  background: radial-gradient(220px 260px at calc(50% + var(--gb-px) * 46%) calc(40% + var(--gb-py) * 40%), rgba(255, 255, 255, .22), rgba(255, 255, 255, 0) 70%);
  mix-blend-mode: screen;
  opacity: .22;
  pointer-events: none;
}
.gb-hit {
  all: unset;
  position: absolute;
  inset: 0;
  z-index: 1;
  cursor: pointer;
}
.gb-label {
  position: absolute;
  left: 22px;
  bottom: 24px;
  right: 16px;
  z-index: 2;
  display: flex;
  flex-direction: column;
  gap: 4px;
  pointer-events: none;
  color: var(--gb-ink);
}
.gb-title {
  font-size: 17px;
  font-weight: 500;
  line-height: 1.15;
  letter-spacing: -.012em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.gb-meta {
  font-family: ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  letter-spacing: .03em;
  color: var(--gb-ink-soft);
  white-space: nowrap;
  animation: gb-roll .5s var(--gb-ease) both;
}
@keyframes gb-roll {
  from { opacity: 0; translate: -6px 0; filter: blur(3px); }
  to { opacity: 1; translate: 0 0; filter: blur(0); }
}

/* ---- entrance ----------------------------------------------------------- */
.gb-root:not([data-entered]) .gb-back { translate: 0 22px; opacity: 0; }
.gb-root:not([data-entered]) .gb-book { translate: 0 -120px; opacity: 0; }
.gb-root:not([data-entered]) .gb-cover { translate: 0 46px; opacity: 0; }
.gb-root:not([data-entered]) .gb-spine,
.gb-root:not([data-entered]) .gb-shadow { opacity: 0; }
.gb-back { transition: translate 1s var(--gb-ease), opacity .9s var(--gb-ease); }
.gb-spine { transition: opacity .75s var(--gb-ease); }

@media (prefers-reduced-motion: reduce) {
  .gb-root *, .gb-root *::before, .gb-root *::after {
    transition-duration: 0s !important;
    transition-delay: 0s !important;
    animation: none !important;
  }
  .gb-tilt { transform: none; }
}
`;
