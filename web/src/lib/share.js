// Share links for the website's own content dialogs.
//
// Deliberately NOT the /b/:id and /v/:id links the root app's lib/share.js
// builds: those are rewritten to public/share.html, a landing page whose
// whole job is to bounce the visitor into the installed app or the Play
// Store. A link shared from the website should open the website — the
// same book/video dialog the sharer was looking at — so these point at
// the SPA routes /books/:id and /videos/:id instead (see src/App.jsx,
// where the optional :bookId/:videoId segment opens that dialog, and
// components/ProtectedRoute.jsx, which parks an unauthenticated visitor
// on /login and sends them back here once they have an account).
//
// The host is fixed rather than read from window.location.origin so a
// link copied off a dev server (localhost:5173) or a Netlify preview
// deploy still resolves for whoever receives it. Never an S3/API URL:
// those are short-lived signed links minted per viewer, and handing one
// to someone else gives them a dead link at best.
const SITE_BASE_URL = 'https://www.viswasampada.com';

export function buildBookShareUrl(bookId) {
  return `${SITE_BASE_URL}/books/${bookId}`;
}

export function buildVideoShareUrl(videoId) {
  return `${SITE_BASE_URL}/videos/${videoId}`;
}

// A bundle has no page of its own — its dialog opens over the books grid
// — so the shareable /bundles/:id form is a thin entry point that bounces
// to /books?bundle=:id (see BundleShareRedirect in src/App.jsx). The
// pretty path is what gets shared; the query string is an implementation
// detail of the grid, and not something to paste into a WhatsApp message.
export function buildBundleShareUrl(bundleId) {
  return `${SITE_BASE_URL}/bundles/${bundleId}`;
}

// Last resort for a browser with no async Clipboard API (or one that
// refuses it outside a secure context — plain http on a LAN IP, say).
function copyViaTextarea(text) {
  const el = document.createElement('textarea');
  el.value = text;
  // Kept on-screen-but-invisible rather than display:none, which would
  // make it unselectable and so uncopyable.
  el.setAttribute('readonly', '');
  el.style.position = 'fixed';
  el.style.top = '-1000px';
  el.style.opacity = '0';
  document.body.appendChild(el);
  el.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    el.remove();
  }
}

// Returns what actually happened so the caller can say so: 'shared' (the
// OS share sheet took it), 'copied' (clipboard fallback), 'cancelled'
// (sheet dismissed — nothing worth reporting) or 'failed'.
//
// navigator.share has to be reached from inside the click handler's own
// task to count as user-activated, which is why nothing is awaited before
// it. Anything other than a dismissal falls through to the clipboard
// instead of leaving the user with nothing: desktop browsers advertise
// the API and then fail on it often enough that it can't be trusted as
// the only path.
export async function shareUrl({ url, title, text }) {
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url });
      return 'shared';
    } catch (err) {
      if (err?.name === 'AbortError') return 'cancelled';
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    return 'copied';
  } catch {
    return copyViaTextarea(url) ? 'copied' : 'failed';
  }
}
