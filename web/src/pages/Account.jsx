import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { patchProfile, postProfileAvatarPhoto } from '../lib/api';
import { squareAvatarFromFile } from '../lib/avatarImage';
import './ContentPage.css';
import './Account.css';

export default function Account() {
  const { session, profile, profileLoading, refreshProfile, signOut } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ fullName: '', mobileNumber: '', country: '', state: '', city: '' });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const photoInput = useRef(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState('');
  // Shown straight after a successful upload so the new picture appears
  // without waiting on the refreshed signed URL.
  const [photoPreview, setPhotoPreview] = useState('');

  useEffect(() => {
    if (!profile) return;
    setForm({
      fullName: profile.full_name || '',
      mobileNumber: profile.mobile_number || '',
      country: profile.country || '',
      state: profile.state || '',
      city: profile.city || '',
    });
  }, [profile]);

  async function onPickPhoto(e) {
    const file = e.target.files?.[0];
    e.target.value = ''; // so re-picking the same file still fires onChange
    if (!file) return;
    setPhotoError('');
    setPhotoBusy(true);
    try {
      const { dataUrl, base64, mimeType } = await squareAvatarFromFile(file);
      await postProfileAvatarPhoto({ base64, mimeType });
      setPhotoPreview(dataUrl);
      await refreshProfile();
    } catch (err) {
      setPhotoError(err.message || "Couldn't update your photo.");
    } finally {
      setPhotoBusy(false);
    }
  }

  function update(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
    setSaved(false);
  }

  async function onSave(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await patchProfile(form);
      setSaved(true);
    } finally {
      setSaving(false);
    }
  }

  const photoUrl = photoPreview || profile?.pfp_url || '';
  const initial = (profile?.full_name || session?.user?.email || '?').trim().charAt(0).toUpperCase();

  return (
    <div className="container content-page">
      <div className="content-page__header">
        <h1>Account</h1>
      </div>

      <div className="account-grid">
        <section className="glass glass-panel">
          <h3 className="account-section__title">Signed in as</h3>

          <div className="account-avatar">
            <span className="account-avatar__frame" data-busy={photoBusy || undefined}>
              {photoUrl ? (
                <img src={photoUrl} alt="Your profile picture" loading="lazy" decoding="async" />
              ) : (
                <span className="account-avatar__initial">{initial}</span>
              )}
            </span>
            <div className="account-avatar__actions">
              <button
                type="button"
                className="btn btn-glass"
                disabled={photoBusy}
                onClick={() => photoInput.current?.click()}
              >
                {photoBusy ? 'Uploading…' : photoUrl ? 'Change photo' : 'Add photo'}
              </button>
              <p className="account-avatar__hint">Cropped square from the centre.</p>
            </div>
            <input
              ref={photoInput}
              className="account-avatar__input"
              type="file"
              accept="image/*"
              onChange={onPickPhoto}
            />
          </div>
          {!!photoError && <p className="account-avatar__error">{photoError}</p>}

          <p className="text-grey">{session?.user?.email}</p>
          {!profileLoading && profile?.role && profile.role !== 'member' && (
            <span className="badge" style={{ marginTop: 10 }}>{profile.role}</span>
          )}
          <button
            className="btn btn-glass"
            style={{ marginTop: 18 }}
            onClick={() => {
              signOut();
              navigate('/');
            }}
          >
            Sign out
          </button>
        </section>

        <form className="glass glass-panel" onSubmit={onSave}>
          <h3 className="account-section__title">Profile details</h3>
          <div className="field">
            <label htmlFor="fullName">Full name</label>
            <input id="fullName" value={form.fullName} onChange={(e) => update('fullName', e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="mobileNumber">Mobile number</label>
            <input id="mobileNumber" value={form.mobileNumber} onChange={(e) => update('mobileNumber', e.target.value)} />
          </div>
          <div className="row account-location">
            <div className="field">
              <label htmlFor="city">City</label>
              <input id="city" value={form.city} onChange={(e) => update('city', e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="state">State</label>
              <input id="state" value={form.state} onChange={(e) => update('state', e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="country">Country</label>
              <input id="country" value={form.country} onChange={(e) => update('country', e.target.value)} />
            </div>
          </div>
          <button className="btn btn-accent" disabled={saving} style={{ marginTop: 8 }}>
            {saving ? 'Saving…' : saved ? 'Saved ✓' : 'Save changes'}
          </button>
        </form>
      </div>
    </div>
  );
}
