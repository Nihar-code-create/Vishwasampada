import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  getVideos,
  postOpenVideo,
  postVideo,
  postVideoOrder,
  postVideoPresign,
  postVideoVerify,
} from '../lib/api';
import { openRazorpayCheckout } from '../lib/razorpay';
import { presignAndUpload } from '../lib/uploads';
import { BOOK_LANGUAGES } from '../lib/languages';
import { useAuth } from '../contexts/AuthContext';
import { useApiData, useDebouncedValue, invalidateApiCache } from '../lib/useApiData';
import { usePagination } from '../lib/usePagination';
import { buildCategories, categoryOf } from '../lib/categories';
import { useRequireSignIn } from '../lib/useRequireSignIn';
import LazyImage from '../components/LazyImage';
import SkeletonGrid from '../components/SkeletonGrid';
import Pagination from '../components/Pagination';
import CategoryBar, { ALL_CATEGORIES } from '../components/CategoryBar';
import VideoDetailModal from '../components/VideoDetailModal';
import VideoPlayerModal from '../components/VideoPlayerModal';
import DashboardBackLink from '../components/DashboardBackLink';
import './ContentPage.css';

// Mounted for both /videos and /videos/:videoId — one route with an
// optional segment (see src/App.jsx), so opening and closing the detail
// dialog navigates without remounting the page and losing the grid's
// search/category/page state.
//
// The URL is the single source of truth for which video is open: that is
// what makes a shared link (lib/share.js) land straight on the dialog,
// and it means the Share button inside the dialog and the address bar can
// never disagree.
export default function Videos() {
  const { isMod, isSignedIn, session } = useAuth();
  const { videoId } = useParams();
  const navigate = useNavigate();
  const requireSignIn = useRequireSignIn();
  const { data, loading, error, refresh } = useApiData('videos', () => getVideos(), { ttlMs: 30_000 });
  const [search, setSearch] = useState('');
  const [showUpload, setShowUpload] = useState(false);
  const debouncedSearch = useDebouncedValue(search, 250);
  const [category, setCategory] = useState(ALL_CATEGORIES);
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState('');
  // The video being watched, together with the signed clips openVideo
  // handed back for it.
  const [watching, setWatching] = useState(null);

  // Looked up in the full list rather than the filtered/paginated one, so
  // a shared link still opens a video the current search would hide.
  // Memoised because `?? []` would otherwise hand the search memo below a
  // fresh array identity on every render while the fetch is still in
  // flight.
  const allVideos = useMemo(() => data?.videos ?? [], [data]);
  const selectedVideo = videoId ? allVideos.find((v) => v.id === videoId) ?? null : null;

  const openDetail = (video) => navigate(`/videos/${video.id}`);
  const closeDetail = () => {
    setActionError('');
    if (videoId) navigate('/videos', { replace: true });
  };

  // Plays the video here instead of bouncing to the Play Store listing:
  // every clip comes back signed from the same endpoint the app uses, so
  // there is nothing the app can show that this can't.
  async function handleWatch(video) {
    if (requireSignIn()) return;
    setActionError('');
    setBusyId(video.id);
    try {
      const { clips } = await postOpenVideo(video.id);
      // The player takes over from here, so the detail dialog gets out of
      // the way — same handoff BookDetailModal makes to the reader.
      closeDetail();
      setWatching({ video, clips: clips ?? [] });
    } catch (err) {
      setActionError(err.message || 'Could not open this video.');
    } finally {
      setBusyId(null);
    }
  }

  // Same order/verify pair as a book purchase (see pages/Books.jsx), and
  // it opens the video straight afterwards so paying and watching is one
  // movement rather than two.
  async function handleBuy(video) {
    if (requireSignIn()) return;
    setActionError('');
    setBusyId(video.id);
    try {
      const order = await postVideoOrder(video.id);
      const payment = await openRazorpayCheckout(order, { title: video.title, email: session?.user?.email });
      await postVideoVerify(video.id, payment);
      invalidateApiCache('videos');
      refresh();
      const { clips } = await postOpenVideo(video.id);
      closeDetail();
      setWatching({ video: { ...video, hasAccess: true }, clips: clips ?? [] });
    } catch (err) {
      if (!err.cancelled) setActionError(err.message || 'Payment failed.');
    } finally {
      setBusyId(null);
    }
  }

  const searchedVideos = useMemo(() => {
    if (!debouncedSearch.trim()) return allVideos;
    const q = debouncedSearch.trim().toLowerCase();
    return allVideos.filter((v) => v.title?.toLowerCase().includes(q) || v.category?.toLowerCase().includes(q));
  }, [allVideos, debouncedSearch]);

  // Same shape as the Books page: chips (and their counts) describe the
  // current search results, and a selection the search has filtered away
  // falls back to "All" rather than emptying the grid.
  const categories = useMemo(() => buildCategories(searchedVideos), [searchedVideos]);
  const activeCategory = categories.some((c) => c.key === category) ? category : ALL_CATEGORIES;

  const videos = useMemo(
    () =>
      activeCategory === ALL_CATEGORIES
        ? searchedVideos
        : searchedVideos.filter((v) => categoryOf(v) === activeCategory),
    [searchedVideos, activeCategory]
  );

  const { page, setPage, pageCount, pageItems } = usePagination(videos, 12);

  return (
    <div className="container content-page">
      <DashboardBackLink />
      <div className="content-page__header">
        <h1>Exclusive Videos</h1>
        <div className="row" style={{ gap: 10 }}>
          <div className="field content-page__search">
            <input
              placeholder="Search videos or category…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {isMod && (
            <button className="btn btn-glass" onClick={() => setShowUpload((s) => !s)}>
              {showUpload ? 'Close' : '+ Upload a video'}
            </button>
          )}
        </div>
      </div>

      {showUpload && (
        <AddVideoForm
          onCreated={() => {
            invalidateApiCache('videos');
            refresh();
            setShowUpload(false);
          }}
        />
      )}

      <CategoryBar
        categories={categories}
        value={activeCategory}
        label="Filter videos by category"
        onChange={(next) => {
          setCategory(next);
          setPage(1);
        }}
      />

      {loading && !data && <SkeletonGrid count={8} />}
      {error && !loading && <p className="content-page__error">Couldn't load videos — {error.message}</p>}
      {/* Only shown out here when no dialog is up to carry it — otherwise
          the same message would appear twice. */}
      {!!actionError && !selectedVideo && <p className="content-page__error">{actionError}</p>}
      {/* A shared link to a video that has since been taken down (or that
          this account can't see) would otherwise just show the plain grid
          with no hint of why. */}
      {!!videoId && !loading && !error && allVideos.length > 0 && !selectedVideo && (
        <p className="content-page__empty">That shared video isn't available any more.</p>
      )}
      {!loading && !error && videos.length === 0 && <p className="content-page__empty">No videos match your search yet.</p>}

      {videos.length > 0 && (
        <>
          <div className="grid grid-cards">
            {pageItems.map((video) => (
              <article
                key={video.id}
                className="glass card card--clickable"
                role="button"
                tabIndex={0}
                onClick={() => openDetail(video)}
                onKeyDown={(e) => {
                  // Enter/Space on the nested Watch/Buy button fires its
                  // click (which stops propagation) but the keydown still
                  // bubbles here — without this guard the shortcut would
                  // open the dialog instead of doing what it says.
                  if (e.target !== e.currentTarget) return;
                  if (e.key === 'Enter' || e.key === ' ') openDetail(video);
                }}
              >
                <div className="card__media">
                  <LazyImage src={video.coverUrl} alt={video.title} aspectRatio="16 / 10" />
                  {!video.isFree && !video.freeForMod && (
                    <span className="badge card__badge">{video.hasAccess ? 'Owned' : 'Paid'}</span>
                  )}
                </div>
                <div className="card__body">
                  <h3 className="card__title">{video.title}</h3>
                  <p className="card__meta">
                    {video.kind === 'course' ? `${video.clipCount} lessons` : 'Single video'} · {video.category}
                  </p>
                  <div className="card__footer">
                    {video.isFree || video.hasAccess ? (
                      <span className="text-grey">{video.isFree || video.freeForMod ? 'Free' : 'Unlocked'}</span>
                    ) : (
                      <span className="card__price">₹{video.price}</span>
                    )}
                    <button
                      type="button"
                      className={`btn ${video.isFree || video.hasAccess || video.freeForMod ? 'btn-accent' : 'btn-glass'}`}
                      style={{ padding: '7px 14px', fontSize: '0.82rem' }}
                      disabled={!isSignedIn || busyId === video.id}
                      // The card itself opens the detail dialog, so this
                      // shortcut has to keep its click to itself.
                      onClick={(e) => {
                        e.stopPropagation();
                        if (video.isFree || video.hasAccess || video.freeForMod) handleWatch(video);
                        else handleBuy(video);
                      }}
                    >
                      {busyId === video.id
                        ? 'Please wait…'
                        : video.isFree || video.hasAccess || video.freeForMod
                          ? 'Watch'
                          : `Buy ₹${video.giftPrice ?? video.price}`}
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
          <Pagination page={page} pageCount={pageCount} onChange={setPage} />
        </>
      )}

      <VideoDetailModal
        video={selectedVideo}
        busy={!!selectedVideo && busyId === selectedVideo.id}
        error={selectedVideo ? actionError : ''}
        onClose={closeDetail}
        onWatch={handleWatch}
        onBuy={handleBuy}
      />

      {watching && (
        <VideoPlayerModal video={watching.video} clips={watching.clips} onClose={() => setWatching(null)} />
      )}
    </div>
  );
}

// Single-video uploads only — the app's course mode (many clips, each with
// its own auto-extracted thumbnail) isn't replicated here; a course still
// needs the app for now.
function AddVideoForm({ onCreated }) {
  const [form, setForm] = useState({ title: '', description: '', language: '', category: '', isFree: true, price: '' });
  const [coverFile, setCoverFile] = useState(null);
  const [videoFile, setVideoFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function update(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    if (!form.language) {
      setError('Choose a language');
      return;
    }
    if (!coverFile) {
      setError('Pick a cover image');
      return;
    }
    if (!videoFile) {
      setError('Pick a video file');
      return;
    }
    setSaving(true);
    try {
      const [coverKey, clipKey] = await Promise.all([
        presignAndUpload(postVideoPresign, 'cover', coverFile),
        presignAndUpload(postVideoPresign, 'clip', videoFile),
      ]);
      await postVideo({
        title: form.title,
        description: form.description,
        language: form.language,
        category: form.category,
        isFree: form.isFree,
        price: form.isFree ? null : Number(form.price),
        kind: 'single',
        coverKey,
        clips: [{ title: form.title, s3Key: clipKey, thumbnailKey: coverKey }],
      });
      onCreated();
    } catch (err) {
      setError(err.message || 'Could not upload this video');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="glass glass-panel admin-upload-form" onSubmit={onSubmit}>
      <div className="row admin-upload-form__row">
        <div className="field">
          <label>Title</label>
          <input required value={form.title} onChange={(e) => update('title', e.target.value)} />
        </div>
        <div className="field">
          <label>Language</label>
          <select required value={form.language} onChange={(e) => update('language', e.target.value)}>
            <option value="" disabled>
              Choose…
            </option>
            {BOOK_LANGUAGES.map((lang) => (
              <option key={lang} value={lang}>
                {lang}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>Category</label>
          <input value={form.category} onChange={(e) => update('category', e.target.value)} />
        </div>
      </div>

      <div className="field">
        <label>Description</label>
        <textarea rows={2} value={form.description} onChange={(e) => update('description', e.target.value)} />
      </div>

      <div className="row admin-upload-form__row">
        <label className="row" style={{ gap: 8 }}>
          <input type="checkbox" checked={form.isFree} onChange={(e) => update('isFree', e.target.checked)} />
          Free to watch
        </label>
        {!form.isFree && (
          <div className="field">
            <label>Price (₹)</label>
            <input type="number" min="1" step="0.01" required value={form.price} onChange={(e) => update('price', e.target.value)} />
          </div>
        )}
      </div>

      <div className="row admin-upload-form__row">
        <div className="field">
          <label>Cover image (16:9)</label>
          <input type="file" accept="image/*" required onChange={(e) => setCoverFile(e.target.files[0])} />
        </div>
        <div className="field">
          <label>Video file</label>
          <input type="file" accept="video/*" required onChange={(e) => setVideoFile(e.target.files[0])} />
        </div>
      </div>

      {error && <p className="field-error">{error}</p>}
      <button className="btn btn-accent" disabled={saving}>
        {saving ? 'Uploading…' : 'Publish video'}
      </button>
    </form>
  );
}
