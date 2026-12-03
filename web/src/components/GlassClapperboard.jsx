import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArtCanvas, fanSlot } from './GlassArt';
import './GlassClapperboard.css';

const DESTINATION = '/videos';
const REVEAL_MS = 550;

// The clapper arm wears the same generated artwork as GlassFolder's and
// GlassBook's back panels — the dark clay "clayRough" marble — so the
// three cards on the Home shelf read as one material. The canvas is
// painted at the WHOLE card's size (not the arm's 20% band) and clipped
// by the arm's overflow, because the noise field normalises on the
// canvas's shorter side: painting a short, wide strip would blow the
// marble's grain up ~3x and break the match with its neighbours.
const ART = 'clayRough';
const ART_SEED = 17;
const ART_BLEED = 24; // oversize + offset, so the art survives the arm's swing

export default function GlassClapperboard({ width, height, videos = [] }) {
  const navigate = useNavigate();
  const board = useRef(null);
  const timer = useRef(null);
  const [open, setOpen] = useState(false);
  const [entered, setEntered] = useState(false);
  const previews = videos.slice(0, 3);
  const density = Math.min(1.5, Math.max(1, typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1));

  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') {
      setEntered(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setEntered(true);
      observer.disconnect();
    }, { threshold: 0.25 });
    observer.observe(board.current);
    return () => observer.disconnect();
  }, []);

  function openVideos(event) {
    if (
      event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) return;

    event.preventDefault();
    if (open) return;
    setOpen(true);
    timer.current = setTimeout(() => navigate(DESTINATION), REVEAL_MS);
  }

  return (
    <Link
      ref={board}
      to={DESTINATION}
      className="glass-clapperboard"
      data-entered={entered || undefined}
      data-open={open || undefined}
      onClick={openVideos}
      style={{ width, height }}
    >
      <span className="glass-clapperboard__previews" aria-hidden="true">
        {previews.map((video, index) => (
          <span
            key={video.id}
            className="glass-clapperboard__preview"
            style={{ '--slot': fanSlot(index, previews.length), '--preview-index': index }}
          >
            {video.coverUrl && <img src={video.coverUrl} alt="" loading="lazy" />}
            <span className="glass-clapperboard__play" />
          </span>
        ))}
      </span>

      <span className="glass-clapperboard__slate">
        <span className="glass-clapperboard__spec" aria-hidden="true" />
        <span className="glass-clapperboard__strip" aria-hidden="true" />
        <span className="glass-clapperboard__label">
          <span className="glass-clapperboard__title">Videos</span>
          <span className="glass-clapperboard__count">
            {videos.length} {videos.length === 1 ? 'video' : 'videos'}
          </span>
        </span>
      </span>

      <span className="glass-clapperboard__arm" aria-hidden="true">
        <ArtCanvas
          className="glass-clapperboard__art"
          art={ART}
          seed={ART_SEED}
          w={width + ART_BLEED}
          h={height + ART_BLEED}
          density={density}
          priority={0}
        />
        <span className="glass-clapperboard__arm-sheen" />
      </span>
    </Link>
  );
}
