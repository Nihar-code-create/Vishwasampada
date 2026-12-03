import { useEffect } from 'react';
import LazyImage from './LazyImage';
import './ServiceDetailModal.css';

// The service cards on pages/Services.jsx are deliberately short — cover
// and title only — so a long description can't stretch one card past the
// rest of the grid. Everything that got cut lives here instead, in the
// order asked for: cover, then name, then the request button, then the
// description. Same shell as BookDetailModal (backdrop click, Escape,
// round close button in the corner); the labels and the action itself
// are decided by Services.jsx and handed down, so this stays a view.
export default function ServiceDetailModal({ service, statusLabel, actionLabel, canAct, busy, onAction, onClose }) {
  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!service) return null;

  return (
    <div className="service-modal" onClick={onClose} role="dialog" aria-modal="true" aria-label={service.title}>
      <div className="service-modal__card glass glass-strong" onClick={(e) => e.stopPropagation()}>
        <button className="service-modal__close" onClick={onClose} aria-label="Close">
          ✕
        </button>

        <div className="service-modal__media">
          <LazyImage src={service.coverUrl} alt={service.title} aspectRatio="16 / 10" />
          {!!statusLabel && <span className="badge service-modal__badge">{statusLabel}</span>}
        </div>

        <h2 className="service-modal__title">{service.title}</h2>

        <button
          className={`btn ${service.isRegistered ? 'btn-glass' : 'btn-accent'} service-modal__action`}
          disabled={!canAct || busy}
          onClick={() => onAction(service)}
        >
          {busy ? 'Please wait…' : actionLabel}
        </button>

        {!!service.description && <p className="service-modal__description">{service.description}</p>}
      </div>
    </div>
  );
}
