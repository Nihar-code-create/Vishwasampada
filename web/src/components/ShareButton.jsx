import { useEffect, useRef, useState } from 'react';
import { shareUrl } from '../lib/share';
import './ShareButton.css';

const LABELS = {
  shared: 'Shared',
  copied: 'Link copied',
  failed: "Couldn't copy the link",
};

// The round share control sitting in the corner of a content dialog —
// mirrors the share icon BookDetailDialog/VideoDetailDialog carry in the
// root app, but hands over a website link (see lib/share.js) rather than
// the app's deep-link shim.
//
// On a phone this opens the OS share sheet; on a desktop browser it
// almost always ends up copying instead, so the button says which of the
// two happened rather than silently doing nothing visible.
export default function ShareButton({ url, title, text, label = 'Share' }) {
  const [status, setStatus] = useState(null);
  const timer = useRef(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  async function onClick(e) {
    // These buttons live inside dialogs (and, on the Videos grid, inside
    // a clickable card) that would otherwise treat the click as "open me".
    e.stopPropagation();
    const result = await shareUrl({ url, title, text });
    if (result === 'cancelled') return;
    setStatus(result);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setStatus(null), 1800);
  }

  return (
    <button type="button" className="share-button" onClick={onClick} aria-label={label} title={label}>
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
        <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="18" cy="5" r="2.6" />
          <circle cx="6" cy="12" r="2.6" />
          <circle cx="18" cy="19" r="2.6" />
          <path d="M8.4 10.8 15.6 6.4M8.4 13.2l7.2 4.4" />
        </g>
      </svg>
      {/* Always mounted (CSS hides it while empty) so the live region is
          there to announce into when the status arrives. */}
      <span className="share-button__toast" role="status" aria-live="polite">
        {status ? LABELS[status] : ''}
      </span>
    </button>
  );
}
