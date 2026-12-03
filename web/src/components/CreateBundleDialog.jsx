import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { postBookBundle } from '../lib/api';
import './CreateBundleDialog.css';

const MAX_COVERS = 3;

export default function CreateBundleDialog({ books, onClose, onCreated }) {
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState([]); // book ids, in the order chosen
  const [covers, setCovers] = useState([]); // subset of `picked`, max 3
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [originalPrice, setOriginalPrice] = useState('');
  const [downloadPrice, setDownloadPrice] = useState('');
  // Set once the mod edits the original price themselves, after which the
  // prefill below stops fighting them for the field.
  const [originalTouched, setOriginalTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return books;
    return books.filter((b) => b.title?.toLowerCase().includes(q) || b.category?.toLowerCase().includes(q));
  }, [books, search]);

  const pickedBooks = useMemo(
    () => picked.map((id) => books.find((b) => b.id === id)).filter(Boolean),
    [picked, books]
  );

  // What the same books would cost bought one by one — the natural "was"
  // figure, offered as a starting point the mod can overwrite.
  const sumOfParts = useMemo(
    () => pickedBooks.reduce((total, b) => total + (b.isFree ? 0 : b.price ?? 0), 0),
    [pickedBooks]
  );

  const suggestedOriginal = originalTouched ? originalPrice : sumOfParts > 0 ? String(sumOfParts) : '';

  function toggleBook(id) {
    const removing = picked.includes(id);
    setPicked(removing ? picked.filter((x) => x !== id) : [...picked, id]);
    // A book that leaves the bundle cannot stay on as its cover.
    if (removing) setCovers((prev) => prev.filter((x) => x !== id));
  }

  function toggleCover(id) {
    setCovers((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= MAX_COVERS) return prev;
      return [...prev, id];
    });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    // A struck-through price at or below what is being charged advertises
    // a discount that does not exist, and the server rejects it. If the
    // mod never touched the field it is only our prefill, so drop it
    // quietly rather than blocking them on a value they did not type.
    const original = Number(suggestedOriginal);
    const validOriginal = suggestedOriginal !== '' && Number.isFinite(original) && original > Number(price);
    if (originalTouched && suggestedOriginal !== '' && !validOriginal) {
      setError('The original price must be higher than the bundle price.');
      return;
    }

    setSaving(true);
    try {
      const { bundle } = await postBookBundle({
        title,
        description,
        bookIds: picked,
        coverBookIds: covers,
        price,
        originalPrice: validOriginal ? suggestedOriginal : '',
        downloadPrice,
      });
      onCreated(bundle);
    } catch (err) {
      setError(err.message || 'Could not create the bundle.');
    } finally {
      setSaving(false);
    }
  }

  return createPortal(
    <div className="bundle-form" onClick={onClose} role="dialog" aria-modal="true" aria-label="Create a bundle">
      <form className="bundle-form__card glass glass-strong" onClick={(e) => e.stopPropagation()} onSubmit={handleSubmit}>
        <button type="button" className="bundle-form__close" onClick={onClose} aria-label="Close">
          ✕
        </button>

        <h2 className="bundle-form__title">Create a bundle offer</h2>
        <p className="bundle-form__note">
          Filed under <strong>Bundles</strong> automatically. Buying it unlocks every book in it.
        </p>

        <fieldset className="bundle-form__step">
          <legend>1 · Pick the books</legend>
          <input
            className="bundle-form__search"
            placeholder="Search your uploaded books…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="bundle-form__books">
            {visible.length === 0 && <p className="bundle-form__empty">No books match that.</p>}
            {visible.map((b) => (
              <label key={b.id} className="bundle-form__book">
                <input type="checkbox" checked={picked.includes(b.id)} onChange={() => toggleBook(b.id)} />
                {b.coverUrl && <img src={b.coverUrl} alt="" className="bundle-form__thumb" loading="lazy" decoding="async" />}
                <span className="bundle-form__book-text">
                  <span className="bundle-form__book-title">{b.title}</span>
                  <span className="bundle-form__book-meta">
                    {b.category} · {b.isFree ? 'Free' : `₹${b.price}`}
                  </span>
                </span>
              </label>
            ))}
          </div>
          <p className="bundle-form__picked-count">
            {picked.length} selected{sumOfParts > 0 && ` · ₹${sumOfParts} bought separately`}
          </p>
        </fieldset>

        {picked.length > 0 && (
          <fieldset className="bundle-form__step">
            <legend>2 · Choose up to {MAX_COVERS} cover books</legend>
            <p className="bundle-form__hint">
              These three are fanned out as the bundle's artwork. Leave blank to use the first three.
            </p>
            <div className="bundle-form__covers">
              {pickedBooks.map((b) => (
                <button
                  type="button"
                  key={b.id}
                  className="bundle-form__cover"
                  aria-pressed={covers.includes(b.id)}
                  onClick={() => toggleCover(b.id)}
                  title={b.title}
                >
                  {b.coverUrl ? <img src={b.coverUrl} alt={b.title} loading="lazy" decoding="async" /> : <span>{b.title}</span>}
                  {covers.includes(b.id) && (
                    <span className="bundle-form__cover-order">{covers.indexOf(b.id) + 1}</span>
                  )}
                </button>
              ))}
            </div>
          </fieldset>
        )}

        <fieldset className="bundle-form__step">
          <legend>3 · Name and price it</legend>
          <div className="field">
            <label htmlFor="bundle-title">Bundle name</label>
            <input id="bundle-title" value={title} onChange={(e) => setTitle(e.target.value)} required />
          </div>
          <div className="field">
            <label htmlFor="bundle-desc">Description (optional)</label>
            <textarea id="bundle-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="bundle-form__prices">
            <div className="field">
              <label htmlFor="bundle-price">Bundle price (₹)</label>
              <input
                id="bundle-price"
                type="number"
                min="1"
                step="1"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="bundle-original">Original price (₹)</label>
              <input
                id="bundle-original"
                type="number"
                min="1"
                step="1"
                value={suggestedOriginal}
                onChange={(e) => {
                  setOriginalTouched(true);
                  setOriginalPrice(e.target.value);
                }}
                placeholder="Optional"
              />
            </div>
            <div className="field">
              <label htmlFor="bundle-download">Download price (₹)</label>
              <input
                id="bundle-download"
                type="number"
                min="1"
                step="1"
                value={downloadPrice}
                onChange={(e) => setDownloadPrice(e.target.value)}
                placeholder="Optional"
              />
            </div>
          </div>
        </fieldset>

        {!!error && <p className="bundle-form__error">{error}</p>}

        <div className="bundle-form__actions">
          <button type="button" className="btn btn-glass" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button className="btn btn-accent" disabled={saving || picked.length < 2 || !title.trim() || !price}>
            {saving ? 'Creating…' : 'Upload bundle'}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}
