import { lazy, Suspense, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { getGalleryPhotos, postGalleryPhoto } from '../lib/api';
import { fileToBase64 } from '../lib/uploads';
import { useAuth } from '../contexts/AuthContext';
import { useApiData, invalidateApiCache } from '../lib/useApiData';
import Lightbox from '../components/Lightbox';
import DashboardBackLink from '../components/DashboardBackLink';
import './ContentPage.css';
import './Gallery.css';

const PhantomGallery = lazy(() => import('../components/PhantomGallery'));

// The Gallery tab is the same full-screen spread the dashboard's "Images"
// folder opens into — PhantomGallery's `fullscreen` mode, not the little
// contained stage this page used to show inside the page grid. Its own
// back button leaves the takeover, so the page chrome (header, upload
// button) is replaced by controls floating over the photos.
export default function Gallery() {
  const { isMod } = useAuth();
  const navigate = useNavigate();
  const { data, loading, error, refresh } = useApiData('gallery', () => getGalleryPhotos(), { ttlMs: 30_000 });
  const [lightboxIndex, setLightboxIndex] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const photos = data?.photos ?? [];
  const photoUrls = photos.map((p) => p.url);

  async function handleFilesPicked(e) {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setUploadError('');
    setUploading(true);
    try {
      // One request per photo (same as the app) rather than a batch
      // endpoint — uploadGalleryPhoto in the lambda only ever takes one
      // image at a time.
      for (const file of files) {
        const imageBase64 = await fileToBase64(file);
        await postGalleryPhoto({ imageBase64, mimeType: file.type });
      }
      invalidateApiCache('gallery');
      refresh();
    } catch (err) {
      setUploadError(err.message || 'Could not upload one or more photos.');
    } finally {
      setUploading(false);
    }
  }

  // Until there is something to spread across the screen, stay an ordinary
  // page — a full-viewport black takeover with nothing in it would just
  // look broken.
  if (loading || error || photos.length === 0) {
    return (
      <div className="container content-page">
        <DashboardBackLink />
        <div className="content-page__header">
          <h1>Gallery</h1>
          {isMod && (
            <label className="btn btn-glass gallery-upload-btn">
              {uploading ? 'Uploading…' : '+ Add photos'}
              <input type="file" accept="image/*" multiple hidden disabled={uploading} onChange={handleFilesPicked} />
            </label>
          )}
        </div>
        {uploadError && <p className="content-page__error">{uploadError}</p>}
        {loading && <p className="content-page__empty">Loading the gallery…</p>}
        {error && !loading && <p className="content-page__error">Couldn't load the gallery — {error.message}</p>}
        {!loading && !error && photos.length === 0 && <p className="content-page__empty">No photos yet.</p>}
      </div>
    );
  }

  return (
    <Suspense fallback={<div className="gallery-stage-placeholder skeleton" />}>
      <PhantomGallery photos={photos} fullscreen onClose={() => navigate('/')} onImageClick={(_src, i) => setLightboxIndex(i)} />

      {/* Portalled for the same reason PhantomGallery's takeover is: it has
          to share the root stacking context with the spread, or it would
          sit behind it. */}
      {createPortal(
        <div className="gallery-overlay">
          <p className="gallery-overlay__hint">Drag to look around · click a photo to open it</p>
          {isMod && (
            <label className="btn btn-glass gallery-overlay__upload">
              {uploading ? 'Uploading…' : '+ Add photos'}
              <input type="file" accept="image/*" multiple hidden disabled={uploading} onChange={handleFilesPicked} />
            </label>
          )}
          {uploadError && <p className="gallery-overlay__error">{uploadError}</p>}
        </div>,
        document.body
      )}

      <Lightbox
        items={photoUrls}
        index={lightboxIndex}
        alt="Gallery photo"
        onIndexChange={setLightboxIndex}
        onClose={() => setLightboxIndex(null)}
      />
    </Suspense>
  );
}
