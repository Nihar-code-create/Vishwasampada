import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import './PhantomGallery.css';

// Adapted from a Cue/21st.dev "Phantom Infinite Gallery" demo (originally
// TSX, no Tailwind/shadcn — it's plain inline CSS, so nothing extra to
// install) into this project's plain-JS React, and simplified from the
// original after real testing turned up two bugs in the ported version:
//
// - Dragging barely worked: the original also started a "press and hold
//   zooms in on the spot you're pressing" timer on every pointerdown
//   (120ms). That timer kept nudging `offset` toward a zoomed-in pivot on
//   every frame regardless of what the user did next — so starting a drag
//   raced against an already-in-flight zoom retarget, fighting the
//   pointer. Removed entirely; a plain press no longer does anything
//   until you actually move the pointer past the drag threshold.
// - Clicking a photo opened a from-scratch "focus card" animation system
//   (compute a target size, animate position/scale/opacity by hand,
//   type out a caption letter by letter, track cursor tilt via a
//   MutationObserver...). That's a lot of custom, unverified machinery
//   for what's really just "show this photo bigger" — replaced with a
//   callback (`onImageClick`) so the caller can reuse the site's already-
//   working Lightbox component instead of a second, fragile one.
//
// What's left — and kept, since it's the part that actually makes this
// feel different from the plain paginated Gallery page — is the infinite
// tiling grid you drag/throw around, the cursor spotlight, and the subtle
// 3D arc tilt across the row.
//
// Two render modes, picked by `fullscreen`:
// - fullscreen (default; used by the Home "Images" folder): a fixed,
//   full-viewport takeover with its own back/close buttons, Escape to
//   exit, and the page scroll locked behind it.
// - contained (`fullscreen={false}`; used by the Gallery page): sits
//   inline in the page's normal layout at a given `height`, no close
//   button of its own (it's just page content, not a modal) and no
//   scroll lock. All the positioned layers (#pg-stage, spotlight, dim,
//   vignette) are `position: absolute` against this component's own root
//   rather than `position: fixed` against the viewport, and the arc-tilt
//   math and spotlight coordinates are measured against the stage's own
//   bounding rect instead of window.innerWidth/innerHeight — so both
//   modes share one implementation with no viewport-vs-container special
//   casing beyond the root element's own position/size.
const CFG = {
  cellSize: 190,
  hoverColor: '#d97757',
  cellPadding: 10,
  arcAmount: 0.5,
  arcMaxAngleDeg: 24,
  arcAxis: 'horizontal',
  edgeFade: 0.25,
  parallaxEnabled: true,
  parallaxStrength: 0.1,
  parallaxEase: 0.12,
  inertiaEnabled: true,
  throwFriction: 0.92,
  throwVelocityScale: 1,
  throwMinSpeed: 80,
  throwMaxSpeed: 2500,
  // 4px was below the noise floor of a finger: a touch almost never
  // lands and lifts within 4px, so on a phone every tap latched as a
  // drag and no photo ever opened. The threshold is what starts the
  // grid moving; TAP_SLOP is the separate, more forgiving budget a
  // press has to stay inside to still count as a tap when it lifts.
  DRAG_THRESHOLD: 8,
  TAP_SLOP: 14,
  GRID_SIZE: 20,
};

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const toRad = (d) => (d * Math.PI) / 180;

function calcArcTransform(opts) {
  const { cellCenterX, cellCenterY, viewportW, viewportH, arcAxis, arcMaxAngleDeg, arcAmount } = opts;
  const maxAngle = toRad(arcMaxAngleDeg) * clamp(arcAmount, 0, 1);
  if (maxAngle === 0) return { z: 0, yawDeg: 0, pitchDeg: 0, edgeFactor: 0 };
  if (arcAxis === 'horizontal') {
    const dx = (cellCenterX - viewportW / 2) / (viewportW / 2);
    const angle = dx * maxAngle;
    const radius = viewportW / (2 * Math.sin(Math.max(0.001, maxAngle)));
    const z = -radius * (Math.cos(angle) - 1);
    const yawDeg = -(angle * 180) / Math.PI;
    return { z, yawDeg, pitchDeg: 0, edgeFactor: Math.min(1, Math.abs(dx)) };
  }
  const dy = (cellCenterY - viewportH / 2) / (viewportH / 2);
  const angle = dy * maxAngle;
  const radius = viewportH / (2 * Math.sin(Math.max(0.001, maxAngle)));
  const z = -radius * (Math.cos(angle) - 1);
  const pitchDeg = (angle * 180) / Math.PI;
  return { z, yawDeg: 0, pitchDeg, edgeFactor: Math.min(1, Math.abs(dy)) };
}

export default function PhantomGallery({ photos, onClose, onImageClick, fullscreen = true, height = '70vh' }) {
  const rootRef = useRef(null);
  const stageRef = useRef(null);
  const gridRef = useRef(null);
  const spotlightRef = useRef(null);

  useEffect(() => {
    if (!fullscreen) return undefined;
    function onKey(e) {
      if (e.key === 'Escape') onClose?.();
    }
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [fullscreen, onClose]);

  useEffect(() => {
    if (!photos || photos.length === 0) return undefined;

    const urls = photos.map((p) => p.url);

    let offset = { x: 0, y: 0 };
    let targetOffset = { x: 0, y: 0 };
    let inertia = { x: 0, y: 0 };
    let velocity = { x: 0, y: 0 };
    let mouseOffset = { x: 0, y: 0 };
    let targetMouseOff = { x: 0, y: 0 };
    let viewport = { w: 0, h: 0 };
    let isPressing = false;
    let isDragging = false;
    let inertiaActive = false;
    let pressPos = { x: 0, y: 0 };
    let pressTime = 0;
    let startOffset = { x: 0, y: 0 };
    let lastMove = { x: 0, y: 0, t: performance.now() };
    let lastTime = performance.now();
    let rafId = 0;

    const root = rootRef.current;
    const stage = stageRef.current;
    const grid = gridRef.current;
    const cellCache = {};

    function measure() {
      const rect = root.getBoundingClientRect();
      viewport = { w: rect.width, h: rect.height };
    }
    measure();

    function ensureCell(gx, gy) {
      const key = `${gx}-${gy}`;
      let el = cellCache[key];
      if (!el) {
        el = document.createElement('div');
        el.className = 'pg-cell';
        const thumb = document.createElement('div');
        thumb.className = 'pg-thumb';
        el.appendChild(thumb);
        el.addEventListener('mouseenter', () => {
          el.style.outline = `2px solid ${CFG.hoverColor}`;
        });
        el.addEventListener('mouseleave', () => {
          el.style.outline = 'none';
        });
        grid.appendChild(el);
        cellCache[key] = el;
      }
      return el;
    }

    function render() {
      const cellWithGap = CFG.cellSize;
      const startX = Math.floor(-offset.x / cellWithGap) - 5;
      const startY = Math.floor(-offset.y / cellWithGap) - 5;
      const active = new Set();

      for (let y = startY; y < startY + CFG.GRID_SIZE; y++) {
        for (let x = startX; x < startX + CFG.GRID_SIZE; x++) {
          const idx = Math.abs((x + y * 3) % urls.length);
          const key = `${x}-${y}`;
          active.add(key);
          const el = ensureCell(x, y);

          const tileLeft = x * cellWithGap + offset.x + mouseOffset.x + inertia.x;
          const tileTop = y * cellWithGap + offset.y + mouseOffset.y + inertia.y;
          const cx = tileLeft + CFG.cellSize / 2;
          const cy = tileTop + CFG.cellSize / 2;

          const { z, yawDeg, pitchDeg, edgeFactor } = calcArcTransform({
            cellCenterX: cx,
            cellCenterY: cy,
            viewportW: viewport.w,
            viewportH: viewport.h,
            arcAxis: CFG.arcAxis,
            arcMaxAngleDeg: CFG.arcMaxAngleDeg,
            arcAmount: CFG.arcAmount,
          });
          const scale = 1 - CFG.edgeFade * (edgeFactor * edgeFactor);
          const opacity = 1 - 0.4 * (edgeFactor * CFG.arcAmount);

          el.style.left = `${tileLeft}px`;
          el.style.top = `${tileTop}px`;
          el.style.width = `${CFG.cellSize}px`;
          el.style.height = `${CFG.cellSize}px`;
          el.style.padding = `${CFG.cellPadding}px`;
          el.style.transform = `translate3d(0, 0, ${z}px) rotateY(${yawDeg}deg) rotateX(${pitchDeg}deg) scale(${scale})`;
          el.style.opacity = String(opacity);
          el.dataset.src = urls[idx];
          // The grid tiles the same photos over and over, so the cell
          // also has to say *which* photo it is for the viewer to be
          // able to step to the next one.
          el.dataset.index = String(idx);

          const thumb = el.querySelector('.pg-thumb');
          // Quoted: an unquoted url() token ends at the first comma or
          // bracket, which a signed URL is free to contain.
          thumb.style.backgroundImage = `url("${urls[idx]}")`;
        }
      }
      for (const key in cellCache) {
        if (!active.has(key)) {
          cellCache[key].remove();
          delete cellCache[key];
        }
      }
    }

    function tick() {
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (!isDragging) {
        offset.x += (targetOffset.x - offset.x) * 0.15;
        offset.y += (targetOffset.y - offset.y) * 0.15;
        if (Math.abs(offset.x - targetOffset.x) < 0.1) offset.x = targetOffset.x;
        if (Math.abs(offset.y - targetOffset.y) < 0.1) offset.y = targetOffset.y;
      }
      if (CFG.inertiaEnabled && inertiaActive) {
        const f = Math.pow(CFG.throwFriction, dt * 60);
        velocity.x *= f;
        velocity.y *= f;
        const speed = Math.hypot(velocity.x, velocity.y);
        if (speed < 1) {
          inertiaActive = false;
        } else {
          inertia.x += velocity.x * dt;
          inertia.y += velocity.y * dt;
        }
      }
      const applyPa = CFG.parallaxEnabled && !isDragging;
      mouseOffset.x += ((applyPa ? targetMouseOff.x : 0) - mouseOffset.x) * CFG.parallaxEase;
      mouseOffset.y += ((applyPa ? targetMouseOff.y : 0) - mouseOffset.y) * CFG.parallaxEase;

      render();
      rafId = requestAnimationFrame(tick);
    }
    rafId = requestAnimationFrame(tick);

    const spotlightEl = spotlightRef.current;
    function updateSpotlight(clientX, clientY) {
      const rect = root.getBoundingClientRect();
      spotlightEl.style.setProperty('--mx', `${clientX - rect.left}px`);
      spotlightEl.style.setProperty('--my', `${clientY - rect.top}px`);
    }
    updateSpotlight(viewport.w / 2, viewport.h / 2);

    const onPointerDown = (e) => {
      if (inertiaActive) {
        // Commit whatever the throw had reached so far as the new base,
        // rather than snapping back to where the throw started.
        offset = { x: offset.x + inertia.x, y: offset.y + inertia.y };
        targetOffset = { ...offset };
        inertia = { x: 0, y: 0 };
        inertiaActive = false;
      }
      try {
        stage.setPointerCapture(e.pointerId);
      } catch {
        // Ignored — only reachable with a synthetic/already-released
        // pointer id; a real press always has an active pointer to capture.
      }
      isPressing = true;
      isDragging = false;
      stage.classList.remove('dragging');
      pressTime = performance.now();
      lastMove = { x: e.clientX, y: e.clientY, t: performance.now() };
      velocity = { x: 0, y: 0 };
      pressPos = { x: e.clientX, y: e.clientY };
      startOffset = { ...offset };
    };

    const onPointerMove = (e) => {
      updateSpotlight(e.clientX, e.clientY);
      if (isPressing) {
        const now = performance.now();
        const dt = Math.max(0.001, (now - lastMove.t) / 1000);
        const dx = e.clientX - lastMove.x;
        const dy = e.clientY - lastMove.y;
        const vx = clamp((dx / dt) * CFG.throwVelocityScale, -CFG.throwMaxSpeed, CFG.throwMaxSpeed);
        const vy = clamp((dy / dt) * CFG.throwVelocityScale, -CFG.throwMaxSpeed, CFG.throwMaxSpeed);
        velocity.x = vx * 0.6 + velocity.x * 0.4;
        velocity.y = vy * 0.6 + velocity.y * 0.4;
        lastMove = { x: e.clientX, y: e.clientY, t: now };
      } else if (CFG.parallaxEnabled) {
        const rect = root.getBoundingClientRect();
        targetMouseOff.x = (rect.width / 2 - (e.clientX - rect.left)) * CFG.parallaxStrength;
        targetMouseOff.y = (rect.height / 2 - (e.clientY - rect.top)) * CFG.parallaxStrength;
      }
      if (!isPressing) return;
      const dx = e.clientX - pressPos.x;
      const dy = e.clientY - pressPos.y;
      if (!isDragging && Math.hypot(dx, dy) > CFG.DRAG_THRESHOLD) {
        isDragging = true;
        stage.classList.add('dragging');
      }
      if (isDragging) {
        offset.x = startOffset.x + dx;
        offset.y = startOffset.y + dy;
        targetOffset = { ...offset };
      }
    };

    const endPress = (e) => {
      isPressing = false;

      // Whether this was a tap is decided here, from where the pointer
      // actually ended up, rather than from the isDragging latch — a
      // press that wobbled past the drag threshold and came back is
      // still a tap to the person who made it. There is deliberately no
      // time limit: resting a finger on a photo for a second before
      // lifting is still someone asking to open it, and nothing else on
      // this surface wants a long press.
      const moved =
        e && e.clientX != null ? Math.hypot(e.clientX - pressPos.x, e.clientY - pressPos.y) : Infinity;
      const wasTap = e?.type === 'pointerup' && moved <= CFG.TAP_SLOP;

      const speed = Math.hypot(velocity.x, velocity.y);
      // A tap must never throw the grid, however much jitter the finger
      // left in the velocity estimate.
      if (CFG.inertiaEnabled && !wasTap && speed >= CFG.throwMinSpeed) {
        inertiaActive = true;
      } else {
        inertiaActive = false;
        inertia = { x: 0, y: 0 };
      }
      isDragging = false;
      stage.classList.remove('dragging');
      targetMouseOff = { x: 0, y: 0 };

      if (wasTap) {
        // The whole stack under the point, not just the topmost element:
        // the caller is free to float its own chrome over the spread
        // (the Gallery page puts a hint and an upload button there), and
        // a photo under one of those should still open.
        const stack =
          typeof document.elementsFromPoint === 'function'
            ? document.elementsFromPoint(e.clientX, e.clientY)
            : [document.elementFromPoint(e.clientX, e.clientY)];
        let cell = null;
        for (const node of stack) {
          cell = node?.closest?.('.pg-cell');
          if (cell) break;
        }
        if (cell?.dataset.src) onImageClick?.(cell.dataset.src, Number(cell.dataset.index));
      }
    };

    stage.addEventListener('pointerdown', onPointerDown);
    stage.addEventListener('pointermove', onPointerMove);
    stage.addEventListener('pointerup', endPress);
    stage.addEventListener('pointercancel', endPress);

    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(root);

    return () => {
      cancelAnimationFrame(rafId);
      stage.removeEventListener('pointerdown', onPointerDown);
      stage.removeEventListener('pointermove', onPointerMove);
      stage.removeEventListener('pointerup', endPress);
      stage.removeEventListener('pointercancel', endPress);
      resizeObserver.disconnect();
      for (const key in cellCache) cellCache[key].remove();
    };
  }, [photos, onImageClick]);

  const root = (
    <div ref={rootRef} className={`pg-root ${fullscreen ? 'pg-root--fullscreen' : 'pg-root--contained'}`} style={!fullscreen ? { height } : undefined}>
      <div id="pg-stage" ref={stageRef}>
        <div id="pg-grid" ref={gridRef} />
      </div>
      <div id="pg-dim" />
      <div id="pg-spotlight" ref={spotlightRef} />
      <div id="pg-vignette" />

      {fullscreen && (
        <>
          <button type="button" className="pg-back" onClick={onClose}>
            <span aria-hidden="true">←</span> Back to dashboard
          </button>
          <button className="pg-close" onClick={onClose} aria-label="Close gallery">
            ✕
          </button>
        </>
      )}
    </div>
  );

  // Contained mode is ordinary page content and stays where it is written.
  // The full-screen takeover is portalled to <body> so it clears the
  // stacking context .main opens with `position: relative; z-index: 1`,
  // which would otherwise keep it underneath the sticky header.
  return fullscreen ? createPortal(root, document.body) : root;
}
