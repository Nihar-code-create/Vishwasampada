import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import './ServicesGear.css';

const DESTINATION = '/services';
const REVEAL_MS = 550;

// The gear outline, as a clip-path polygon in percentages of a square
// box. Built once at module load rather than drawn as an SVG so the same
// shape can clip several stacked layers (rim, body, sheen) — that's how
// the accent rim follows the teeth instead of the element's box: an inner
// copy of the shape, inset by a hair, sits on top of an accent one.
const TEETH = 12;
const TIP_R = 50;
const ROOT_R = 36;

function gearPolygon(teeth, tip, root) {
  const step = 360 / teeth;
  const at = (r, deg) => {
    const a = ((deg - 90) * Math.PI) / 180;
    return `${(50 + r * Math.cos(a)).toFixed(2)}% ${(50 + r * Math.sin(a)).toFixed(2)}%`;
  };
  const pts = [];
  for (let i = 0; i < teeth; i++) {
    const c = i * step;
    pts.push(at(root, c - step * 0.3)); // tooth root, leading edge
    pts.push(at(tip, c - step * 0.15)); // tapered tip — the "spike"
    pts.push(at(tip, c + step * 0.15));
    pts.push(at(root, c + step * 0.3));
    pts.push(at(root, c + step * 0.5)); // valley between this tooth and the next
  }
  return `polygon(${pts.join(',')})`;
}

const GEAR = gearPolygon(TEETH, TIP_R, ROOT_R);

// `size` is the card's side in px — the gear is square and sits in the
// Home shelf beside the folder, book and clapperboard, so it's handed
// the same height those cards are drawn at (see Home.jsx).
export default function ServicesGear({ services = [], size }) {
  const navigate = useNavigate();
  const timer = useRef(null);
  const root = useRef(null);
  const [opening, setOpening] = useState(false);
  const [entered, setEntered] = useState(false);
  const previews = services.filter((service) => service.coverUrl).slice(0, 3);

  useEffect(() => () => clearTimeout(timer.current), []);

  function openServices(event) {
    if (
      event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) return;

    event.preventDefault();
    if (opening) return;
    setOpening(true);
    timer.current = setTimeout(() => navigate(DESTINATION), REVEAL_MS);
  }

  // Arrives the same way the clapperboard beside it does: nothing plays
  // until the shelf is actually on screen, so the gear is still turning
  // into place when it is first looked at rather than having finished
  // somewhere above the fold.
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') {
      setEntered(true);
      return undefined;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setEntered(true);
        observer.disconnect();
      },
      { threshold: 0.25 }
    );
    observer.observe(root.current);
    return () => observer.disconnect();
  }, []);

  return (
    <Link
      ref={root}
      className="services-gear"
      to={DESTINATION}
      data-entered={entered || undefined}
      data-opening={opening || undefined}
      onClick={openServices}
      style={size ? { width: size } : undefined}
    >
      <span className="services-gear__stage">
        <span className="services-gear__previews" aria-hidden="true">
          {previews.map((service, index) => (
            <img
              key={service.id}
              src={service.coverUrl}
              alt=""
              loading="lazy"
              style={{
                '--slot': index - (previews.length - 1) / 2,
                '--order': index,
                '--lift': index === (previews.length - 1) / 2 ? '-229%' : '-160%',
              }}
            />
          ))}
        </span>

        <span className="services-gear__wheel" style={{ clipPath: GEAR }} aria-hidden="true">
          <span className="services-gear__body" style={{ clipPath: GEAR }} />
        </span>

        <span className="services-gear__hub">
          <span className="services-gear__label">Services</span>
        </span>
      </span>
    </Link>
  );
}
