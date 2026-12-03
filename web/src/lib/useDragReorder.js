import { useCallback, useEffect, useRef, useState } from 'react';

// How long a card has to be held before it lifts. Long enough not to fire
// on a tap that opens the book, short enough not to feel broken.
const LONG_PRESS_MS = 420;
// Movement before the hold completes is a scroll or a sloppy tap, not a
// drag — so the press is abandoned rather than turning into one.
const CANCEL_SLOP = 12;
// A lifted card swallows the click that its own pointerup produces. The
// flag is cleared on that click, and on this timer for the cases where no
// click follows at all (touch, or releasing outside the card).
const CLICK_GUARD_MS = 400;

// Long-press-and-drag reordering for a grid of cards, built on pointer
// events so one implementation covers mouse, pen and touch. HTML5
// drag-and-drop would have been less code but has no notion of a long
// press, and on touch it is either unavailable or hostile.
//
// The list reorders live underneath the finger (`onMove` is called with
// the pair to swap) rather than dragging a floating copy around: with a
// responsive grid the card's eventual slot is the only honest preview of
// where it will land, and the caller already re-renders it there.
//
// `onMove(fromId, toId)` should move `fromId` to wherever `toId` sits and
// is called many times during one drag; `onDrop()` fires once, on release,
// and is where the new order gets persisted.
export function useDragReorder({ enabled, onMove, onDrop }) {
  const [draggingId, setDraggingId] = useState(null);
  const press = useRef({ id: null, timer: 0, x: 0, y: 0, lifted: false, moved: false, swallowClick: false });

  const finish = useCallback(
    (commit) => {
      const state = press.current;
      clearTimeout(state.timer);
      const { lifted, moved } = state;
      state.id = null;
      state.timer = 0;
      state.lifted = false;
      state.moved = false;
      setDraggingId(null);
      if (!lifted) return;
      state.swallowClick = true;
      setTimeout(() => {
        press.current.swallowClick = false;
      }, CLICK_GUARD_MS);
      // A card held and put straight back down has not reordered
      // anything, so there is nothing to save.
      if (commit && moved) onDrop();
    },
    [onDrop]
  );

  // Two things the page does by default that a drag has to suppress.
  //
  // Touch: dragging a card would scroll the page under it. The listener
  // has to be native and non-passive — React's own are passive, so
  // preventDefault() from a JSX handler is ignored.
  //
  // Mouse: holding and moving selects the titles the pointer sweeps
  // across, which both looks wrong and leaves a highlight behind.
  //
  // Both are only in force while a card is actually lifted, so ordinary
  // scrolling and selecting over the grid are untouched.
  useEffect(() => {
    if (!draggingId) return undefined;
    const block = (e) => e.preventDefault();
    document.addEventListener('touchmove', block, { passive: false });
    document.body.classList.add('is-dragging');
    window.getSelection()?.removeAllRanges();
    return () => {
      document.removeEventListener('touchmove', block);
      document.body.classList.remove('is-dragging');
    };
  }, [draggingId]);

  // Read by the hold timer rather than captured by it: reordering can be
  // switched off (a mod signing out) during the 420 ms a card is being
  // held, and lifting one then would leave it stuck — getItemProps hands
  // back nothing once disabled, so there would be no pointerup to end it.
  const enabledRef = useRef(enabled);
  useEffect(() => {
    enabledRef.current = enabled;
  }, [enabled]);

  useEffect(() => () => clearTimeout(press.current.timer), []);

  const getItemProps = (id) => {
    if (!enabled) return {};
    return {
      'data-drag-id': id,
      onPointerDown(e) {
        if (e.button != null && e.button !== 0) return;
        const target = e.currentTarget;
        const { pointerId } = e;
        press.current = {
          ...press.current,
          id,
          x: e.clientX,
          y: e.clientY,
          lifted: false,
          moved: false,
          timer: setTimeout(() => {
            if (!enabledRef.current) return;
            press.current.lifted = true;
            setDraggingId(id);
            try {
              // Keeps the move/up events coming to this card even once
              // the pointer has travelled over its neighbours.
              target.setPointerCapture(pointerId);
            } catch {
              // Safari throws for a pointer that is already released;
              // the drag still works, it just ends at the first gap.
            }
          }, LONG_PRESS_MS),
        };
      },

      onPointerMove(e) {
        const state = press.current;
        if (state.id !== id) return;
        if (!state.lifted) {
          if (Math.hypot(e.clientX - state.x, e.clientY - state.y) > CANCEL_SLOP) finish(false);
          return;
        }
        // Which card is under the pointer right now. Read from the
        // document rather than tracked with enter/leave handlers, because
        // pointer capture means the neighbours never see the pointer.
        const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-drag-id]');
        const overId = over?.getAttribute('data-drag-id');
        if (overId && overId !== id) {
          state.moved = true;
          onMove(id, overId);
        }
      },

      onPointerUp() {
        if (press.current.id === id) finish(true);
      },

      onPointerCancel() {
        if (press.current.id === id) finish(false);
      },

      // The press that ended a drag must not also open the card.
      onClickCapture(e) {
        if (!press.current.swallowClick) return;
        press.current.swallowClick = false;
        e.preventDefault();
        e.stopPropagation();
      },

      // A long press on touch otherwise raises the text-selection or
      // context menu right as the card lifts.
      onContextMenu(e) {
        if (press.current.id === id) e.preventDefault();
      },
    };
  };

  return { draggingId, getItemProps };
}
