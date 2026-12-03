import { useState } from 'react';
import { getServices, postRegisterForService, deleteUnregisterFromService } from '../lib/api';
import { useApiData, invalidateApiCache } from '../lib/useApiData';
import LazyImage from '../components/LazyImage';
import SkeletonGrid from '../components/SkeletonGrid';
import ServiceDetailModal from '../components/ServiceDetailModal';
import { useAuth } from '../contexts/AuthContext';
import './ContentPage.css';

const TYPE_LABEL = { live: 'Live now', available: 'Available', unavailable: 'Unavailable' };

// Shared by the card and the dialog so the two can't drift apart.
function actionLabel(service) {
  if (service.buttonType === 'request') return service.isRegistered ? 'Registered ✓' : 'Request';
  if (service.buttonType === 'join_group') return 'Join group ↗';
  return 'Register ↗';
}

export default function Services() {
  const { data, loading, error, refresh } = useApiData('services', () => getServices(), { ttlMs: 30_000 });
  const { isSignedIn } = useAuth();
  const [busyId, setBusyId] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const services = data?.services ?? [];
  const selected = services.find((s) => s.id === selectedId) ?? null;

  async function handleAction(service) {
    if (!isSignedIn) return;
    setBusyId(service.id);
    try {
      if (service.buttonType === 'request') {
        if (service.isRegistered) await deleteUnregisterFromService(service.id);
        else await postRegisterForService(service.id);
        invalidateApiCache('services');
        await refresh();
      } else if (service.actionUrl) {
        window.open(service.actionUrl, '_blank', 'noopener,noreferrer');
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="container content-page">
      <div className="content-page__header">
        <h1>Services</h1>
      </div>

      {loading && !data && <SkeletonGrid count={6} />}
      {error && !loading && <p className="content-page__error">Couldn't load services — {error.message}</p>}
      {!loading && !error && services.length === 0 && <p className="content-page__empty">No services right now.</p>}

      {services.length > 0 && (
        <div className="grid grid-cards">
          {services.map((service) => (
            <article
              key={service.id}
              className="glass card card--clickable"
              role="button"
              tabIndex={0}
              onClick={() => setSelectedId(service.id)}
              onKeyDown={(e) => {
                // Only when the card itself has focus — the button
                // inside it handles its own Enter/Space.
                if (e.target !== e.currentTarget) return;
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setSelectedId(service.id);
                }
              }}
            >
              <div className="card__media">
                <LazyImage src={service.coverUrl} alt={service.title} aspectRatio="16 / 10" />
                <span className="badge card__badge">{TYPE_LABEL[service.serviceType]}</span>
              </div>
              <div className="card__body">
                <h3 className="card__title">{service.title}</h3>
                <div className="card__footer">
                  <span className="text-grey">{service.registrationCount} registered</span>
                  <button
                    className={`btn ${service.isRegistered ? 'btn-glass' : 'btn-accent'}`}
                    style={{ padding: '7px 14px', fontSize: '0.82rem' }}
                    disabled={!isSignedIn || busyId === service.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleAction(service);
                    }}
                  >
                    {actionLabel(service)}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <ServiceDetailModal
        service={selected}
        statusLabel={selected ? TYPE_LABEL[selected.serviceType] : ''}
        actionLabel={selected ? actionLabel(selected) : ''}
        canAct={isSignedIn}
        busy={!!selected && busyId === selected.id}
        onAction={handleAction}
        onClose={() => setSelectedId(null)}
      />
    </div>
  );
}
