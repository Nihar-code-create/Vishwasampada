import { createPortal } from 'react-dom';
import './ServicePeek.css';

// Decorative mascots for the "Our Services" cards. Hovering a card slides
// that service's image in from both screen edges — the left copy as-is,
// the right copy mirrored — anchored below the viewport floor so only the
// top of each one rises into view, like something peeking around a corner.
//
// The layer is portalled to <body> on purpose: .glass sets backdrop-filter,
// which makes a containing block for position:fixed descendants, so a layer
// rendered inside the service grid would anchor to the card instead of the
// viewport.
//
// Every service's pair is mounted at once rather than swapping one <img>'s
// src. That keeps the exit animation (the pair has to stay in the DOM to
// slide back out), avoids a first-hover flash while the PNG decodes, and
// lets two pairs cross-fade when the pointer slides between cards.
export default function ServicePeek({ services, activeTitle }) {
  return createPortal(
    <div className="service-peek" aria-hidden="true">
      {services.map((s) => (
        <div
          key={s.title}
          className="service-peek__pair"
          data-tone={s.peekTone}
          data-active={s.title === activeTitle || undefined}
        >
          <img className="service-peek__img service-peek__img--left" src={s.image} alt="" loading="lazy" decoding="async" />
          <img className="service-peek__img service-peek__img--right" src={s.image} alt="" loading="lazy" decoding="async" />
        </div>
      ))}
    </div>,
    document.body
  );
}
