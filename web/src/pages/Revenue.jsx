import { useEffect, useState } from 'react';
import { getRevenueDetail, getRevenueSummary } from '../lib/api';
import { useApiData, invalidateApiCache } from '../lib/useApiData';
import DashboardBackLink from '../components/DashboardBackLink';
import './ContentPage.css';
import './Revenue.css';

// Browser counterpart of RevenueDialog.js in the app, against the same
// /admin/revenue endpoints. Only settled payments are shown: the
// endpoint also reports pending and failed orders, but those are money
// that never arrived, and putting them next to real income only invites
// the two being read as one figure.
//
// The caveat the app's own comment records still applies to what is
// shown — where payment_orders has no exact amount for an order, the
// total falls back to the content's *current* price, because none of the
// access tables store what was actually charged at the time. The page
// says so rather than presenting the figures as settled accounts.
const inr = (n) =>
  `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

export default function Revenue() {
  const { data, loading, error, refresh } = useApiData('admin-revenue', () => getRevenueSummary(), { ttlMs: 30_000 });
  const [openCategory, setOpenCategory] = useState(null);

  const categories = data?.categories ?? [];

  return (
    <div className="container content-page">
      <DashboardBackLink />
      <div className="content-page__header">
        <h1>Revenue</h1>
        <button
          className="btn btn-glass"
          onClick={() => {
            invalidateApiCache('admin-revenue');
            refresh();
          }}
          disabled={loading}
        >
          Refresh
        </button>
      </div>

      {loading && !data && <p className="content-page__empty">Adding it up…</p>}
      {error && !loading && <p className="content-page__error">Couldn't load revenue — {error.message}</p>}

      {!!data && (
        <>
          <div className="glass glass-panel revenue__total">
            <p>Total earned (paid)</p>
            <strong>{inr(data.grandTotalPaid)}</strong>
          </div>

          <ul className="revenue__list">
            {categories.map((cat) => (
              <li key={cat.key}>
                <button type="button" className="glass revenue__row" onClick={() => setOpenCategory(cat.key)}>
                  <span className="revenue__row-head">
                    <span className="revenue__label">{cat.label}</span>
                    <span className="revenue__paid">{inr(cat.paidTotal)}</span>
                  </span>
                  <span className="revenue__meta">
                    {/* Settled payments only. Pending and failed orders
                        are money that never arrived, and showing them
                        beside real income only invites reading the two
                        as one number. */}
                    <span>
                      {cat.paidCount} {cat.paidCount === 1 ? 'payment' : 'payments'}
                    </span>
                    <span aria-hidden="true">›</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>

          <p className="revenue__caveat">
            Successful payments only. Where an order's exact amount wasn't recorded at the time, the item's
            current price is used instead, so treat these as the best available estimate rather than a ledger.
          </p>
        </>
      )}

      {openCategory && (
        <RevenueDetail
          category={categories.find((c) => c.key === openCategory)}
          onClose={() => setOpenCategory(null)}
        />
      )}
    </div>
  );
}

function RevenueDetail({ category, onClose }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setItems(null);
    setError('');
    getRevenueDetail(category.key)
      .then((res) => {
        if (!cancelled) setItems(res.items ?? []);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load these payments.');
      });
    return () => {
      cancelled = true;
    };
  }, [category.key]);

  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="revenue__sheet" onClick={onClose} role="dialog" aria-modal="true" aria-label={category.label}>
      <div className="revenue__sheet-card glass glass-strong" onClick={(e) => e.stopPropagation()}>
        <button className="revenue__sheet-close" onClick={onClose} aria-label="Close">
          ✕
        </button>
        <h2>{category.label}</h2>
        <p className="text-grey">
          {category.paidCount} paid · {inr(category.paidTotal)}
        </p>

        {!items && !error && <p className="content-page__empty">Loading…</p>}
        {!!error && <p className="content-page__error">{error}</p>}
        {items?.length === 0 && <p className="content-page__empty">Nothing here yet.</p>}

        {!!items?.length && (
          <ul className="revenue__items">
            {items.map((item, i) => (
              <li key={`${item.item_title}-${item.purchased_at}-${i}`}>
                <span className="revenue__item-main">
                  <span className="revenue__item-title">{item.item_title || '—'}</span>
                  <span className="text-grey">{item.buyer_name || 'Unknown buyer'}</span>
                </span>
                <span className="revenue__item-side">
                  <strong>{inr(item.amount)}</strong>
                  <span className="text-grey">
                    {item.purchased_at ? new Date(item.purchased_at).toLocaleDateString() : ''}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
