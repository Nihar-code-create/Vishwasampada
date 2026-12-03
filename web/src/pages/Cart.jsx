import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useCart } from '../contexts/CartContext';
import { useAuth } from '../contexts/AuthContext';
import { getAddresses, postAddress, postBookCartOrder, postBookCartVerify, postRedeemCode } from '../lib/api';
import { openRazorpayCheckout } from '../lib/razorpay';
import { downloadReceipt } from '../lib/receipt';
import { useApiData, invalidateApiCache } from '../lib/useApiData';
import LazyImage from '../components/LazyImage';
import './ContentPage.css';
import './Cart.css';

export default function Cart() {
  const { items, updateQuantity, removeItem, subtotal, clearCart } = useCart();
  const { isSignedIn, isMod, session } = useAuth();
  const { data, refresh } = useApiData('addresses', () => (isSignedIn ? getAddresses() : Promise.resolve({ addresses: [] })));
  const addresses = data?.addresses ?? [];
  const [selectedId, setSelectedId] = useState(null);
  const [showNewAddress, setShowNewAddress] = useState(false);
  const [redeemCode, setRedeemCode] = useState('');
  const [showRedeemForm, setShowRedeemForm] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [placedOrder, setPlacedOrder] = useState(null);
  const [error, setError] = useState('');

  const activeAddressId = selectedId || addresses[0]?.id || null;

  // One combined Razorpay payment for the whole cart (not one per book) —
  // the order is created pending, paid for, then verified, at which point
  // the server grants read access to every book in it. A valid redeem
  // code can zero out the whole bill, in which case the server marks it
  // paid on the spot and there's no Razorpay step at all. A receipt is
  // built from this same cart + address right after, not fetched back
  // from the server.
  async function handleCheckout() {
    if (!activeAddressId) {
      setError('Add an address first');
      return;
    }
    setError('');
    setPlacing(true);
    try {
      const cartOrder = await postBookCartOrder({
        addressId: activeAddressId,
        items: items.map((i) => ({ bookId: i.id, quantity: i.quantity })),
        redeemCode: isMod ? undefined : redeemCode.trim() || undefined,
      });

      if (!cartOrder.free) {
        const payment = await openRazorpayCheckout(cartOrder, { title: 'Vishwasampada Books', email: session?.user?.email });
        await postBookCartVerify({ bookCartOrderId: cartOrder.bookCartOrderId, ...payment });
      }

      const address = addresses.find((a) => a.id === activeAddressId);
      setPlacedOrder({
        id: cartOrder.bookCartOrderId,
        createdAt: new Date().toISOString(),
        totalAmount: cartOrder.amount / 100,
        freeForMod: cartOrder.freeForMod,
        discountAmount: cartOrder.discountAmount || 0,
        items: items.map((i) => ({ title: i.title, unitPrice: cartOrder.freeForMod ? 0 : i.price, quantity: i.quantity })),
        address: {
          fullName: address.full_name,
          phone: address.phone,
          line1: address.line1,
          line2: address.line2,
          city: address.city,
          state: address.state,
          postalCode: address.postal_code,
        },
      });
      clearCart();
    } catch (err) {
      if (!err.cancelled) setError(err.message || 'Payment failed.');
    } finally {
      setPlacing(false);
    }
  }

  if (placedOrder) {
    return (
      <div className="container content-page">
        <div className="glass glass-panel cart-confirm">
          <h2>{placedOrder.freeForMod ? 'Order placed' : 'Payment successful 🎉'}</h2>
          <p className="text-grey">
            Order <strong>#{placedOrder.id.slice(0, 8)}</strong> for ₹{placedOrder.totalAmount.toFixed(2)}
            {placedOrder.discountAmount > 0 && ` (₹${placedOrder.discountAmount.toFixed(2)} off with your redeem code)`}
            {placedOrder.freeForMod ? ' is confirmed.' : ' is paid — your books are unlocked under Read E-Books.'}
          </p>
          <div className="row" style={{ gap: 10, marginTop: 16 }}>
            <button className="btn btn-accent" onClick={() => downloadReceipt(placedOrder)}>
              Download receipt
            </button>
            <Link to="/books" className="btn btn-glass">Back to books</Link>
          </div>
        </div>
      </div>
    );
  }

  if (!isSignedIn) {
    return (
      <div className="container content-page">
        <p className="content-page__empty">
          <Link to="/login" className="text-accent">Sign in</Link> to check out.
        </p>
      </div>
    );
  }

  return (
    <div className="container content-page">
      <div className="content-page__header">
        <h1>Your cart</h1>
      </div>

      {items.length === 0 ? (
        <p className="content-page__empty">
          Your cart is empty. <Link to="/books" className="text-accent">Browse books</Link>.
        </p>
      ) : (
        <div className="cart-layout">
          <div className="stack cart-items">
            {items.map((item) => (
              <div key={item.id} className="glass cart-item">
                <LazyImage src={item.imageUrl} alt={item.title} className="cart-item__image" aspectRatio="1 / 1.3" />
                <div className="cart-item__body">
                  <h3>{item.title}</h3>
                  <span className="text-accent">{isMod ? 'Free' : `₹${item.price}`}</span>
                </div>
                <div className="cart-item__qty">
                  <button onClick={() => updateQuantity(item.id, item.quantity - 1)}>−</button>
                  <span>{item.quantity}</span>
                  <button onClick={() => updateQuantity(item.id, item.quantity + 1)}>+</button>
                </div>
                <button className="btn btn-ghost" onClick={() => removeItem(item.id)}>Remove</button>
              </div>
            ))}
          </div>

          <div className="glass glass-panel cart-summary">
            <h3>Address</h3>
            {addresses.length === 0 && !showNewAddress && (
              <p className="text-grey">No saved address yet — add one before checking out.</p>
            )}
            {addresses.map((addr) => (
              <label key={addr.id} className={`cart-address ${activeAddressId === addr.id ? 'cart-address--active' : ''}`}>
                <input
                  type="radio"
                  name="address"
                  checked={activeAddressId === addr.id}
                  onChange={() => setSelectedId(addr.id)}
                />
                <span>
                  <strong>{addr.full_name}</strong> · {addr.phone}
                  <br />
                  {addr.line1}{addr.line2 ? `, ${addr.line2}` : ''}, {addr.city}, {addr.state} {addr.postal_code}
                </span>
              </label>
            ))}

            {showNewAddress ? (
              <NewAddressForm
                onSaved={(id) => {
                  invalidateApiCache('addresses');
                  refresh();
                  setSelectedId(id);
                  setShowNewAddress(false);
                }}
                onCancel={() => setShowNewAddress(false)}
              />
            ) : (
              <button className="btn btn-glass" style={{ marginTop: 10 }} onClick={() => setShowNewAddress(true)}>
                + Add new address
              </button>
            )}

            <hr className="cart-summary__divider" />
            <div className="field">
              <label>Redeem code (optional)</label>
              <input
                placeholder="Have a code?"
                value={redeemCode}
                onChange={(e) => setRedeemCode(e.target.value)}
              />
            </div>

            <hr className="cart-summary__divider" />
            <div className="row cart-summary__row">
              <span>Total</span>
              <strong>{isMod ? 'Free' : `₹${subtotal.toFixed(2)}`}</strong>
            </div>
            {error && <p className="field-error">{error}</p>}
            <button className="btn btn-accent" style={{ width: '100%', marginTop: 14 }} disabled={placing || !activeAddressId} onClick={handleCheckout}>
              {placing ? 'Processing…' : isMod ? 'Place order' : `Pay ₹${subtotal.toFixed(2)}`}
            </button>

            {isMod && (
              <>
                <hr className="cart-summary__divider" />
                {showRedeemForm ? (
                  <CreateRedeemCodeForm onCreated={() => setShowRedeemForm(false)} onCancel={() => setShowRedeemForm(false)} />
                ) : (
                  <button className="btn btn-ghost" onClick={() => setShowRedeemForm(true)}>
                    + Create redeem code
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function NewAddressForm({ onSaved, onCancel }) {
  const [form, setForm] = useState({ fullName: '', phone: '', line1: '', line2: '', city: '', state: '', postalCode: '', country: 'India' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function update(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function onSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const { id } = await postAddress({ ...form, isDefault: true });
      onSaved(id);
    } catch (err) {
      setError(err.message || 'Could not save this address');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="stack cart-address-form" onSubmit={onSubmit}>
      <div className="field"><label>Full name</label><input required value={form.fullName} onChange={(e) => update('fullName', e.target.value)} /></div>
      <div className="field"><label>Phone</label><input required value={form.phone} onChange={(e) => update('phone', e.target.value)} /></div>
      <div className="field"><label>Address line 1</label><input required value={form.line1} onChange={(e) => update('line1', e.target.value)} /></div>
      <div className="field"><label>Address line 2 (optional)</label><input value={form.line2} onChange={(e) => update('line2', e.target.value)} /></div>
      <div className="row" style={{ gap: 10 }}>
        <div className="field"><label>City</label><input required value={form.city} onChange={(e) => update('city', e.target.value)} /></div>
        <div className="field"><label>State</label><input required value={form.state} onChange={(e) => update('state', e.target.value)} /></div>
        <div className="field"><label>Postal code</label><input required value={form.postalCode} onChange={(e) => update('postalCode', e.target.value)} /></div>
      </div>
      {error && <p className="field-error">{error}</p>}
      <div className="row" style={{ gap: 10 }}>
        <button className="btn btn-accent" disabled={saving}>{saving ? 'Saving…' : 'Save address'}</button>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function CreateRedeemCodeForm({ onCreated, onCancel }) {
  const [form, setForm] = useState({ code: '', discountAmount: '', maxUses: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function update(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function onSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await postRedeemCode({
        code: form.code,
        discountAmount: Number(form.discountAmount),
        maxUses: form.maxUses === '' ? null : Number(form.maxUses),
      });
      onCreated();
    } catch (err) {
      setError(err.message || 'Could not create this code');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="stack cart-address-form" onSubmit={onSubmit}>
      <div className="field">
        <label>Code</label>
        <input required value={form.code} onChange={(e) => update('code', e.target.value.toUpperCase())} />
      </div>
      <div className="row" style={{ gap: 10 }}>
        <div className="field">
          <label>Discount (₹ off)</label>
          <input type="number" min="1" step="0.01" required value={form.discountAmount} onChange={(e) => update('discountAmount', e.target.value)} />
        </div>
        <div className="field">
          <label>Max uses (optional)</label>
          <input type="number" min="1" step="1" value={form.maxUses} onChange={(e) => update('maxUses', e.target.value)} />
        </div>
      </div>
      {error && <p className="field-error">{error}</p>}
      <div className="row" style={{ gap: 10 }}>
        <button className="btn btn-accent" disabled={saving}>{saving ? 'Creating…' : 'Create code'}</button>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
