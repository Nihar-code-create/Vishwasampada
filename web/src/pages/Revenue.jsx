import { useEffect, useState } from 'react';
import { getRevenueDetail, getRevenueSummary, getRevenueTransactions } from '../lib/api';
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

const dateTime = (v) =>
  v ? new Date(v).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '';

export default function Revenue() {
  const { data, loading, error, refresh } = useApiData('admin-revenue', () => getRevenueSummary(), { ttlMs: 30_000 });
  const {
    data: ledger,
    loading: ledgerLoading,
    error: ledgerError,
    refresh: refreshLedger,
  } = useApiData('admin-revenue-transactions', () => getRevenueTransactions(), { ttlMs: 30_000 });
  const [openCategory, setOpenCategory] = useState(null);
  // Two ways of reading the same money: totals rolled up by category, or
  // the flat ledger of individual payments. They do not have to agree --
  // see the note under the ledger -- so they are separate views rather
  // than one screen where the difference would look like an error.
  const [view, setView] = useState('categories');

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
            invalidateApiCache('admin-revenue-transactions');
            refresh();
            refreshLedger();
          }}
          disabled={loading || ledgerLoading}
        >
          Refresh
        </button>
      </div>

      <div className="revenue__tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={view === 'categories'}
          className={'revenue__tab' + (view === 'categories' ? ' is-active' : '')}
          onClick={() => setView('categories')}
        >
          By category
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === 'transactions'}
          className={'revenue__tab' + (view === 'transactions' ? ' is-active' : '')}
          onClick={() => setView('transactions')}
        >
          All transactions
        </button>
      </div>

      {view === 'transactions' && (
        <Transactions ledger={ledger} loading={ledgerLoading} error={ledgerError} />
      )}

      {view === 'categories' && loading && !data && <p className="content-page__empty">Adding it up…</p>}
      {view === 'categories' && error && !loading && (
        <p className="content-page__error">Couldn't load revenue — {error.message}</p>
      )}

      {view === 'categories' && !!data && (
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

      {view === 'categories' && openCategory && (
        <RevenueDetail
          category={categories.find((c) => c.key === openCategory)}
          onClose={() => setOpenCategory(null)}
        />
      )}
    </div>
  );
}

// Every successful payment, newest first. Unlike the category roll-up
// this is a ledger of recorded amounts only — no falling back to an
// item's current price — which is what makes it the view to reconcile
// against the Razorpay dashboard. `reference` is the Razorpay order id,
// so a row can be pasted straight into Razorpay's own search.
//
// It will usually read LOWER than the category totals, and that is
// correct rather than a bug: payment_orders only started recording when
// it was added, so anything bought before that exists in the access
// tables (which the roll-up reads) but has no payment row to list here.
function Transactions({ ledger, loading, error }) {
  if (loading && !ledger) return <p className="content-page__empty">Loading the ledger…</p>;
  if (error && !loading) {
    return <p className="content-page__error">Couldn't load transactions — {error.message}</p>;
  }
  if (!ledger) return null;

  const items = ledger.items ?? [];

  return (
    <>
      <div className="glass glass-panel revenue__total">
        <p>Money received (recorded payments)</p>
        <strong>{inr(ledger.total)}</strong>
      </div>

      {items.length === 0 && <p className="content-page__empty">No successful payments recorded yet.</p>}

      {items.length > 0 && (
        <ul className="revenue__items revenue__ledger">
          {items.map((item, i) => (
            <li key={(item.reference ?? item.category) + '-' + item.paidAt + '-' + i}>
              <span className="revenue__item-main">
                <span className="revenue__item-title">{item.itemTitle || item.label}</span>
                <span className="text-grey">
                  {item.buyerName || 'Unknown buyer'} · {item.label}
                </span>
                {!!item.reference && <span className="revenue__ref">{item.reference}</span>}
              </span>
              <span className="revenue__item-side">
                <strong>{inr(item.amount)}</strong>
                <span className="text-grey">{dateTime(item.paidAt)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}

      <p className="revenue__caveat">
        {ledger.count} successful {ledger.count === 1 ? 'payment' : 'payments'}, newest first — exact amounts as
        recorded at the time. Purchases made before payment recording was added have no row here, so this can read
        lower than the category totals. Shop orders are included, and are marked paid by a mod on delivery rather
        than through Razorpay.
      </p>
    </>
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
