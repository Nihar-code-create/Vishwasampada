import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import './CategoryBar.css';

export const ALL_CATEGORIES = '__all__';

// Horizontal strip of category chips above a media grid. Shared by the
// Books and Videos pages — both store a free-text `category` per item and
// have no lookup table, so the list is derived from whatever the loaded
// items actually use (same approach as the Lambda's listBookCategories).
export default function CategoryBar({ categories, value, onChange, label }) {
  const scrollerRef = useRef(null);
  const activeRef = useRef(null);
  // Which edges have content hidden past them, so the fades below only
  // appear on a side there is actually more to scroll towards.
  const [edges, setEdges] = useState({ start: false, end: false });

  const measure = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    // Slop, not an exact 0: the scroller carries a little horizontal
    // padding (room for focus rings), so scrollIntoView on the first chip
    // parks it a couple of pixels in — not far enough to mean "there is
    // more over there", which is all the fades are claiming.
    const SLOP = 8;
    setEdges({ start: el.scrollLeft > SLOP, end: el.scrollLeft < max - SLOP });
  }, []);

  useLayoutEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    measure();
    // Chip widths depend on font loading and the container on viewport
    // width, so a one-off measurement on mount is not enough.
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    for (const child of el.children) ro.observe(child);
    return () => ro.disconnect();
  }, [measure, categories]);

  // Keep the selected chip on screen — it can start out scrolled past when
  // the list is long, or be pushed off when categories change underneath.
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [value, categories]);

  // A single category is no choice at all, so the strip would just be
  // noise next to the grid it filters.
  if (categories.length < 2) return null;

  const options = [{ key: ALL_CATEGORIES, name: 'All' }, ...categories];

  return (
    <div className="category-bar" data-fade-start={edges.start || undefined} data-fade-end={edges.end || undefined}>
      <div
        className="category-bar__scroller"
        ref={scrollerRef}
        onScroll={measure}
        role="group"
        aria-label={label}
        // A scrollable region is only reachable by keyboard-only users if
        // it can take focus; the chips inside are buttons, so this just
        // covers scrolling the strip itself.
        tabIndex={0}
      >
        {options.map((c) => {
          const selected = c.key === value;
          return (
            <button
              key={c.key}
              type="button"
              ref={selected ? activeRef : null}
              className="category-bar__chip"
              aria-pressed={selected}
              onClick={() => onChange(c.key)}
            >
              <span className="category-bar__name">{c.name}</span>
              {c.count != null && <span className="category-bar__count">{c.count}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
