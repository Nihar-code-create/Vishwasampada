import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import LazyImage from './LazyImage';
import ShareButton from './ShareButton';
import { buildVideoShareUrl } from '../lib/share';
import './VideoDetailModal.css';

// Browser counterpart of components/VideoDetailDialog.js in the root app,
// and the video half of what BookDetailModal does here: the thing a
// shared /videos/:id link opens into.
//
// It deliberately stops at "watch or buy" — the lesson list a course
// shows in the app lives in VideoPlayerModal on the website, because the
// clips only arrive (signed) once /videos/:id/open has been called, which
// is exactly what Watch does. See pages/Videos.jsx for the handlers.
export default function VideoDetailModal({ video, busy, error, onClose, onWatch, onBuy }) {
  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!video) return null;

  const canWatch = video.isFree || video.hasAccess || video.freeForMod;
  const isCourse = video.kind === 'course';

  return createPortal(
    <div className="video-modal" onClick={onClose} role="dialog" aria-modal="true">
      <div className="video-modal__card glass glass-strong" onClick={(e) => e.stopPropagation()}>
        <button className="video-modal__close" onClick={onClose} aria-label="Close">
          ✕
        </button>

        <div className="video-modal__tools">
          <ShareButton
            url={buildVideoShareUrl(video.id)}
            title={video.title}
            text={`Watch "${video.title}" on Vishwasampada:`}
            label="Share this video"
          />
        </div>

        <LazyImage src={video.coverUrl} alt={video.title} className="video-modal__cover" aspectRatio="16 / 10" />

        <h2 className="video-modal__title">{video.title}</h2>
        <p className="video-modal__meta-line">
          {video.language}
          {isCourse && ` · ${video.clipCount} ${video.clipCount === 1 ? 'lesson' : 'lessons'}`}
          {!!video.category && ` · ${video.category}`}
        </p>

        <div className={`video-modal__badge ${canWatch ? 'video-modal__badge--free' : 'video-modal__badge--paid'}`}>
          {video.freeForMod ? (
            <span>Free</span>
          ) : !video.isFree && video.hasAccess ? (
            <span>
              <span className="video-modal__strike">₹{video.price}</span> Paid
            </span>
          ) : !video.isFree && video.giftPrice != null ? (
            <span>
              <span className="video-modal__strike">₹{video.price}</span> ₹{video.giftPrice}
            </span>
          ) : (
            <span>{video.isFree ? 'Free' : `₹${video.price}`}</span>
          )}
        </div>

        {!!error && <p className="video-modal__error">{error}</p>}

        <button
          className={`btn ${canWatch ? 'btn-accent' : 'btn-glass'} video-modal__action`}
          onClick={() => (canWatch ? onWatch(video) : onBuy(video))}
          disabled={busy}
        >
          {busy
            ? 'Please wait…'
            : canWatch
              ? isCourse
                ? 'Start watching'
                : 'Watch now'
              : `Buy for ₹${video.giftPrice ?? video.price}`}
        </button>

        {!!video.description && <p className="video-modal__description">{video.description}</p>}

        <p className="video-modal__count">
          {video.accessCount} {video.isFree ? 'watched this' : 'bought this'}
        </p>
      </div>
    </div>,
    document.body
  );
}
