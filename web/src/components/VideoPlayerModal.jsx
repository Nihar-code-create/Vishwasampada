import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './VideoPlayerModal.css';

// Plays a video on the site. This replaces the "Open in app ↗" link the
// video cards used to carry, which sent people to the Play Store listing
// for something they had already paid for here.
//
// Videos.jsx has already called /videos/:id/open by the time this mounts,
// so `clips` arrive signed and ready; a single video is just a one-clip
// one, and a course is the same thing with a lesson list down the side.
// Nothing is preloaded beyond the clip being watched — these are large
// files and a course can hold a lot of them.
export default function VideoPlayerModal({ video, clips, onClose }) {
  const [index, setIndex] = useState(0);
  const videoRef = useRef(null);

  useEffect(() => {
    setIndex(0);
  }, [video?.id]);

  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  if (!video) return null;

  const list = clips ?? [];
  const current = list[Math.min(index, Math.max(0, list.length - 1))] ?? null;
  const isCourse = list.length > 1;

  return createPortal(
    <div className="videoplayer" role="dialog" aria-modal="true" aria-label={`Watching ${video.title}`}>
      <header className="videoplayer__bar">
        <div className="videoplayer__titles">
          <span className="videoplayer__title">{video.title}</span>
          {!!current?.title && isCourse && <span className="videoplayer__subtitle">{current.title}</span>}
        </div>
        <button type="button" className="videoplayer__close" onClick={onClose} aria-label="Close the player">
          ✕
        </button>
      </header>

      <div className={`videoplayer__body${isCourse ? ' videoplayer__body--course' : ''}`}>
        <div className="videoplayer__stage">
          {current ? (
            <video
              // Keyed by clip so switching lessons remounts the element
              // rather than leaving the previous one's buffered state and
              // playback position attached to a different file.
              key={current.id}
              ref={videoRef}
              src={current.url}
              poster={current.thumbnailUrl}
              controls
              autoPlay
              playsInline
              controlsList="nodownload"
              onContextMenu={(e) => e.preventDefault()}
              onEnded={() => setIndex((i) => (i + 1 < list.length ? i + 1 : i))}
            />
          ) : (
            <p className="videoplayer__empty">This video has no playable clips yet.</p>
          )}
        </div>

        {isCourse && (
          <ol className="videoplayer__lessons" aria-label="Lessons">
            {list.map((clip, i) => (
              <li key={clip.id}>
                <button
                  type="button"
                  className={`videoplayer__lesson${i === index ? ' is-current' : ''}`}
                  onClick={() => setIndex(i)}
                  aria-current={i === index || undefined}
                >
                  <span className="videoplayer__lesson-no">{i + 1}</span>
                  <span className="videoplayer__lesson-title">{clip.title || `Lesson ${i + 1}`}</span>
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>,
    document.body
  );
}
