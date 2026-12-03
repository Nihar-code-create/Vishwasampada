import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  getDonationAdmin,
  getDonations,
  patchDonationSettings,
  postDonationOrder,
  postDonationVerify,
} from '../lib/api';
import { openRazorpayCheckout } from '../lib/razorpay';
import { useApiData, invalidateApiCache } from '../lib/useApiData';
import { useAuth } from '../contexts/AuthContext';
import DashboardBackLink from '../components/DashboardBackLink';
import './ContentPage.css';
import './Donate.css';

const PRESETS = [101, 251, 501, 1001, 2501];

const inr = (n) =>
  `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

export default function Donate() {
  const { isSignedIn, isMod, profile } = useAuth();
  const { data, loading, refresh } = useApiData('donations', () => getDonations(), { ttlMs: 30_000 });
  // Mods fetch the private half separately — see getDonationAdmin.
  const { data: admin, refresh: refreshAdmin } = useApiData(
    isMod ? 'donations-admin' : null,
    () => getDonationAdmin(),
    { ttlMs: 30_000 }
  );

  const [amount, setAmount] = useState('501');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [thanks, setThanks] = useState(false);
  const [donorsOpen, setDonorsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Pre-filled from the profile, but still editable: a gift may be meant
  // to stand in someone else's name, or reach a different number.
  useEffect(() => {
    if (profile?.full_name) setName((n) => n || profile.full_name);
    if (profile?.mobile_number) setPhone((p) => p || profile.mobile_number);
  }, [profile?.full_name, profile?.mobile_number]);

  const totalRaised = data?.totalRaised ?? 0;
  // A mod's copy of the list arrives even while it is private, so the
  // "tap to see them" affordance is theirs too; everyone else only gets
  // it once a mod has published it.
  const donors = admin?.donors ?? data?.donors ?? [];
  const donorsVisible = !!data?.donorsVisible || !!admin;

  async function donate(e) {
    e.preventDefault();
    setError('');
    const rupees = Number(amount);
    if (!Number.isFinite(rupees) || rupees < 1) return setError('Enter an amount of ₹1 or more.');
    if (name.trim().length < 2) return setError('Please enter your name.');
    if (phone.trim().length < 6) return setError('Please enter your phone number.');

    setBusy(true);
    try {
      const order = await postDonationOrder({ amount: rupees, name: name.trim(), phone: phone.trim() });
      const payment = await openRazorpayCheckout(order, { title: 'Donation to Vishwasampada', email: profile?.email });
      await postDonationVerify(payment);
      invalidateApiCache('donations');
      await refresh();
      if (isMod) {
        invalidateApiCache('donations-admin');
        await refreshAdmin();
      }
      setThanks(true);
    } catch (err) {
      if (!err.cancelled) setError(err.message || 'That payment did not go through.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container content-page donate">
      <DashboardBackLink />

      {/* The total is the whole illustration: it floats on its own over
          the page's backdrop, with nothing behind it to compete. */}
      <section className="donate__hero">
        <button
          type="button"
          className="donate__total"
          onClick={() => donorsVisible && setDonorsOpen(true)}
          aria-haspopup={donorsVisible ? 'dialog' : undefined}
          data-static={donorsVisible ? undefined : 'true'}
        >
          <span className="donate__total-label">Funds raised</span>
          <span className="donate__total-value">{loading && !data ? '—' : inr(totalRaised)}</span>
          <span className="donate__total-hint">
            {donorsVisible
              ? donors.length > 0
                ? `from ${donors.length} ${donors.length === 1 ? 'donor' : 'donors'} · tap to see them`
                : 'be the first to give'
              : 'thank you to everyone who has given'}
          </span>
        </button>

        {isMod && (
          <button type="button" className="donate__mod-link" onClick={() => setSettingsOpen(true)}>
            Edit total &amp; donor visibility
          </button>
        )}
      </section>

      <section className="glass glass-panel donate__form-panel">
        <h1>Donate</h1>
        <p className="donate__blurb">
          Every rupee goes into the books, videos and counselling Vishwasampada gives away. Give what feels
          right — the amount is never shown publicly, only your name.
        </p>

        {!isSignedIn ? (
          <p className="donate__signin">
            <Link to="/login" className="btn btn-accent">
              Sign in to donate
            </Link>
          </p>
        ) : thanks ? (
          <div className="donate__thanks">
            <p className="donate__thanks-title">Thank you.</p>
            <p className="text-grey">Your gift is recorded. It makes a real difference.</p>
            <button type="button" className="btn btn-glass" onClick={() => setThanks(false)}>
              Give again
            </button>
          </div>
        ) : (
          <form className="donate__form" onSubmit={donate}>
            <div className="donate__presets">
              {PRESETS.map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`donate__preset${String(value) === amount ? ' is-current' : ''}`}
                  onClick={() => setAmount(String(value))}
                >
                  {inr(value)}
                </button>
              ))}
            </div>

            <label className="field donate__amount">
              <span>Amount</span>
              <div className="donate__amount-input">
                <span aria-hidden="true">₹</span>
                <input
                  type="number"
                  min="1"
                  step="1"
                  inputMode="numeric"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                />
              </div>
            </label>

            <label className="field">
              <span>Your name</span>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="As it should appear" required />
            </label>

            <label className="field">
              <span>Phone number</span>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                inputMode="tel"
                placeholder="For the receipt"
                required
              />
            </label>

            {!!error && <p className="content-page__error">{error}</p>}

            <button type="submit" className="btn btn-accent donate__submit" disabled={busy}>
              {busy ? 'Opening payment…' : `Donate ${inr(Number(amount) || 0)}`}
            </button>
          </form>
        )}
      </section>

      {donorsOpen && (
        <DonorList
          donors={donors}
          total={totalRaised}
          isPrivate={isMod && admin?.donorsPublic === false}
          onClose={() => setDonorsOpen(false)}
        />
      )}

      {settingsOpen && (
        <DonationSettings
          current={admin}
          onClose={() => setSettingsOpen(false)}
          onSaved={() => {
            invalidateApiCache('donations');
            invalidateApiCache('donations-admin');
            refresh();
            refreshAdmin();
            setSettingsOpen(false);
          }}
        />
      )}
    </div>
  );
}

function DonorList({ donors, total, isPrivate, onClose }) {
  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="donate__sheet" onClick={onClose} role="dialog" aria-modal="true" aria-label="Donors">
      <div className="donate__sheet-card glass glass-strong" onClick={(e) => e.stopPropagation()}>
        <button className="donate__sheet-close" onClick={onClose} aria-label="Close">
          ✕
        </button>
        <h2>Thank you</h2>
        <p className="text-grey">
          {inr(total)} raised from {donors.length} {donors.length === 1 ? 'donor' : 'donors'}
        </p>
        {isPrivate && (
          <p className="donate__private-note">
            This list is private — only mods can see it. Publish it from “Edit total &amp; donor visibility”.
          </p>
        )}

        {donors.length === 0 ? (
          <p className="content-page__empty">No donations yet.</p>
        ) : (
          // Names only. What each person gave is between them and the
          // foundation, and the endpoint doesn't send it at all.
          <ul className="donate__donors">
            {donors.map((d, i) => (
              <li key={`${d.name}-${d.at}-${i}`}>
                <span className="donate__donor-name">{d.name}</span>
                <span className="text-grey">{d.at ? new Date(d.at).toLocaleDateString() : ''}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

// Mod-only. Two controls, both deliberately blunt: the figure the page
// states, and whether the donor list is public.
function DonationSettings({ current, onClose, onSaved }) {
  const [override, setOverride] = useState(
    current?.totalOverride == null ? '' : String(current.totalOverride)
  );
  const [donorsPublic, setDonorsPublic] = useState(!!current?.donorsPublic);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function save() {
    setError('');
    setBusy(true);
    try {
      await patchDonationSettings({
        totalOverride: override.trim() === '' ? null : Number(override),
        donorsPublic,
      });
      onSaved();
    } catch (err) {
      setError(err.message || 'Could not save that.');
      setBusy(false);
    }
  }

  return (
    <div className="donate__sheet" onClick={onClose} role="dialog" aria-modal="true" aria-label="Donation settings">
      <div className="donate__sheet-card glass glass-strong" onClick={(e) => e.stopPropagation()}>
        <button className="donate__sheet-close" onClick={onClose} aria-label="Close">
          ✕
        </button>
        <h2>Donations</h2>

        <label className="field donate__setting">
          <span>Funds raised shown on the page</span>
          <div className="donate__amount-input">
            <span aria-hidden="true">₹</span>
            <input
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              value={override}
              onChange={(e) => setOverride(e.target.value)}
              placeholder={current?.actualTotal != null ? String(current.actualTotal) : '0'}
            />
          </div>
          <small className="text-grey">
            Leave empty to show what the donations recorded here actually add up to
            {current?.actualTotal != null ? ` (${inr(current.actualTotal)})` : ''}. Set a figure to state a
            campaign total that includes gifts taken outside the site.
          </small>
        </label>

        <label className="donate__toggle">
          <input type="checkbox" checked={donorsPublic} onChange={(e) => setDonorsPublic(e.target.checked)} />
          <span>
            <strong>Show the donor list publicly</strong>
            <small className="text-grey">
              Off: only mods can open the list. Amounts are never shown to anyone either way.
            </small>
          </span>
        </label>

        {!!error && <p className="content-page__error">{error}</p>}

        <div className="donate__setting-actions">
          <button type="button" className="btn btn-glass" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn btn-accent" onClick={save} disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}
