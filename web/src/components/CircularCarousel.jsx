import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import './CircularCarousel.css';

// The books in a bundle, stood around a turntable. Each cover sits on the
// rim of a circle facing outward; spinning the ring brings the next one to
// the front. Drag, flick, arrow-key, or tap a cover to open it.
//
// Geometry: a card at ring position i is placed with
//   rotateY(angle) translateZ(radius)
// and the stage is pushed back by the same radius, so whichever card is at
// the front lands at z = 0 and is never scaled by the perspective. Cards on
// the far side face away from the viewer and are hidden by
// backface-visibility, which is what makes it read as a solid wheel rather
// than a pile of overlapping rectangles.
//
// As in the cover-flow it replaces, the single source of truth is a
// *fractional* ring index painted straight to the DOM — React never sees
// the sixty values a second that the animation produces.

// Radius that spaces `count` cards of width `w` evenly around the rim,
// with a floor so a two- or three-book bundle still reads as a circle
// instead of collapsing into a flat row.
// Timings for a turn of the ring, in milliseconds.
const START_MS = 240;
const PER_CARD_MS = 90;
const MAX_MS = 520;

function prefersReducedMotion() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function ringRadius(count, w, gap) {
  if (count < 2) return 0;
  const ideal = (w * (1 + gap)) / (2 * Math.tan(Math.PI / count));
  return Math.max(ideal, w * 0.95);
}

export default function CircularCarousel({
  slides,
  onActivate,
  onSelect,
  cardWidth = 'clamp(124px, 16vw, 178px)',
  cardRatio = 1.3,
  // Space between neighbouring cards, as a fraction of card width.
  gap = 0.38,
  // Viewer distance as a multiple of card width — smaller is a wider lens.
  perspective = 4.2,
  // Opacity floor for the cards turning away at the sides.
  minOpacity = 0.25,
  label = 'Books in this bundle',
}) {
  const count = slides.length;

  const frameRef = useRef(null);
  const stageRef = useRef(null);
  const cardRefs = useRef([]);
  const posRef = useRef(0);
  const targetRef = useRef(0);
  const widthRef = useRef(0);
  const radiusRef = useRef(0);
  const rafRef = useRef(null);
  const dragRef = useRef(null);
  const draggedRef = useRef(false);

  const [selected, setSelected] = useState(0);

  const indexAt = useCallback((pos) => ((Math.round(pos) % count) + count) % count, [count]);

  const paint = useCallback(() => {
    const radius = radiusRef.current;
    if (!radius) return;
    const stepDeg = 360 / count;
    const pos = posRef.current;

    if (stageRef.current) stageRef.current.style.transform = `translateZ(${-radius}px)`;

    cardRefs.current.forEach((card, index) => {
      if (!card) return;

      // Shortest way round the ring, so a card never unwinds the long way.
      let offset = index - pos;
      offset = ((offset % count) + count) % count;
      if (offset > count / 2) offset -= count;

      const angle = offset * stepDeg;
      card.style.transform = `rotateY(${angle}deg) translateZ(${radius}px)`;

      // Cards fade as they turn away. cos is 1 at the front, 0 at the
      // sides, negative behind — clamped so the rim never goes fully black
      // before backface-visibility hides it anyway.
      const facing = Math.cos((angle * Math.PI) / 180);
      card.style.opacity = String(minOpacity + (1 - minOpacity) * Math.max(facing, 0));
      card.style.zIndex = String(Math.round(100 + facing * 100));
    });
  }, [count, minOpacity]);

  // Driven by elapsed time, not by a per-frame fraction of the remaining
  // distance. The old exponential chase had two problems on a phone: it
  // never really arrived (it crept the last few thousandths over dozens
  // of frames, which reads as sluggish right when the card should be
  // settling), and because it moved a fixed *fraction* each frame it
  // took twice as long in real seconds on a 30fps device as on a 60fps
  // one. A fixed duration with an ease-out curve is the same quick,
  // definite movement everywhere.
  const settle = useCallback(
    (target) => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      targetRef.current = target;
      setSelected(indexAt(target));

      const from = posRef.current;
      const distance = target - from;
      const land = () => {
        posRef.current = target;
        paint();
        rafRef.current = null;
      };

      if (Math.abs(distance) < 0.001 || prefersReducedMotion()) {
        land();
        return;
      }

      // One step is brisk; a flick across several cards is given a
      // little more room without ever dragging on.
      const duration = Math.min(START_MS + Math.abs(distance) * PER_CARD_MS, MAX_MS);
      const start = performance.now();

      const stepFrame = (now) => {
        const p = Math.min(1, (now - start) / duration);
        if (p >= 1) {
          land();
          return;
        }
        // easeOutCubic: most of the travel happens immediately, then it
        // decelerates into place.
        posRef.current = from + distance * (1 - (1 - p) ** 3);
        paint();
        rafRef.current = requestAnimationFrame(stepFrame);
      };
      rafRef.current = requestAnimationFrame(stepFrame);
    },
    [indexAt, paint]
  );

  const goTo = useCallback(
    (index) => {
      const target = index + Math.round((targetRef.current - index) / count) * count;
      settle(target);
    },
    [count, settle]
  );

  const nudge = useCallback((by) => settle(Math.round(targetRef.current) + by), [settle]);

  const onPointerDown = (event) => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    targetRef.current = posRef.current;
    draggedRef.current = false;
    // Capturing the pointer retargets the click that follows to the frame,
    // so the cards cannot carry their own onClick — the tap is resolved
    // from where the gesture started instead.
    const card = event.target.closest?.('[data-card-index]');
    dragRef.current = {
      id: event.pointerId,
      x: event.clientX,
      pos: posRef.current,
      v: 0,
      t: performance.now(),
      index: card ? Number(card.dataset.cardIndex) : null,
    };
  };

  const onPointerMove = (event) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== event.pointerId) return;
    // One card per this many pixels of drag — tied to card width so the
    // wheel turns at the same rate whatever size it is rendered at.
    const pitch = widthRef.current * 1.15;
    if (!pitch) return;
    if (Math.abs(event.clientX - drag.x) > 4) draggedRef.current = true;

    const now = performance.now();
    const previous = posRef.current;
    posRef.current = drag.pos - (event.clientX - drag.x) / pitch;
    drag.v = ((posRef.current - previous) / Math.max(now - drag.t, 1)) * 1000;
    drag.t = now;

    const index = indexAt(posRef.current);
    if (index !== selected) setSelected(index);
    paint();
  };

  const endDrag = (event) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== event.pointerId) return;
    dragRef.current = null;

    if (!draggedRef.current) {
      if (drag.index != null && drag.index !== indexAt(posRef.current)) {
        goTo(drag.index);
        return;
      }
      settle(Math.round(posRef.current));
      if (drag.index != null) onActivate?.(slides[drag.index], drag.index);
      return;
    }

    const carried = Math.max(-2, Math.min(2, drag.v * 0.18));
    settle(Math.round(posRef.current + carried));
  };

  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const measure = () => {
      const card = cardRefs.current[0];
      if (!card) return;
      widthRef.current = card.offsetWidth;
      radiusRef.current = ringRadius(count, card.offsetWidth, gap);
      paint();
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    return () => observer.disconnect();
  }, [paint, count, gap]);

  useEffect(() => {
    onSelect?.(selected);
  }, [selected, onSelect]);

  useEffect(
    () => () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    },
    []
  );

  if (count === 0) return null;

  return (
    <div
      className="ring"
      style={{ '--ring-card': cardWidth, '--ring-ratio': cardRatio }}
      role="region"
      aria-roledescription="carousel"
      aria-label={label}
    >
      <div
        ref={frameRef}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') {
            event.preventDefault();
            nudge(-1);
          } else if (event.key === 'ArrowRight') {
            event.preventDefault();
            nudge(1);
          } else if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onActivate?.(slides[selected], selected);
          }
        }}
        className="ring__frame"
        style={{ perspective: `calc(var(--ring-card) * ${perspective})`, touchAction: 'pan-y' }}
      >
        <div className="ring__stage" ref={stageRef}>
          {slides.map((slide, index) => (
            <div
              key={slide.id ?? index}
              ref={(node) => {
                cardRefs.current[index] = node;
              }}
              role="group"
              aria-roledescription="slide"
              aria-label={`${slide.title ?? ''} (${index + 1} of ${count})`}
              className="ring__card"
              data-card-index={index}
            >
              {slide.src ? (
                <img src={slide.src} alt={slide.title ?? ''} draggable={false} className="ring__img" loading="lazy" decoding="async" />
              ) : (
                <span className="ring__fallback">{slide.title}</span>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="ring__controls">
        <button type="button" className="ring__arrow" aria-label="Previous book" onClick={() => nudge(-1)}>
          ‹
        </button>
        <div className="ring__dots">
          {slides.map((slide, index) => (
            <button
              key={slide.id ?? index}
              type="button"
              aria-label={`Go to book ${index + 1}`}
              aria-current={index === selected}
              className="ring__dot"
              onClick={() => goTo(index)}
            />
          ))}
        </div>
        <button type="button" className="ring__arrow" aria-label="Next book" onClick={() => nudge(1)}>
          ›
        </button>
      </div>
    </div>
  );
}
