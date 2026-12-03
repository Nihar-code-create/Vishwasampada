import { Share } from 'react-native';

// Always the public landing page's own domain — never the user's own
// Server URL override (see serverConfig.js, a dev/testing knob for pointing
// this particular install at a different backend). A link handed to
// someone else has to resolve the same way no matter what this install
// happens to be pointed at, so it's a fixed constant rather than read
// through getBaseUrl(). The page itself lives in web/public/ (deployed to
// Netlify, not part of this app's own build) and only needs the id out of
// the path — see web/public/share.html + web/public/_redirects.
const SHARE_BASE_URL = 'https://www.viswasampada.com';

// Path segment per content type — kept in sync with web/public/_redirects,
// which rewrites /v/:id, /g/:id and /b/:id to web/public/share.html, and with
// the vishwasampada://video|gallery|book/<id> deep links App.js's Linking
// listener parses.
const SHARE_PATH = { video: 'v', gallery: 'g', book: 'b' };

function buildShareUrl(kind, id) {
  return `${SHARE_BASE_URL}/${SHARE_PATH[kind]}/${id}`;
}

// A plain https link rather than the app's own vishwasampada:// scheme on
// purpose — most share targets (WhatsApp, SMS, etc.) only linkify
// http/https, and a bare custom-scheme link gives someone without the app
// nothing to fall back to. web/public/share.html is what actually turns this
// into the real deep link (or the Play Store) once opened.
async function shareLink(kind, id, message, title) {
  const url = buildShareUrl(kind, id);
  try {
    await Share.share({ message: `${message} ${url}`, url, title });
  } catch {
    // Share sheet dismissed/failed — nothing worth surfacing to the user.
  }
}

export function buildVideoShareUrl(videoId) {
  return buildShareUrl('video', videoId);
}

export function shareVideo(video) {
  return shareLink('video', video.id, `Watch "${video.title}" on Vishwasampada:`, video.title);
}

export function buildGalleryShareUrl(photoId) {
  return buildShareUrl('gallery', photoId);
}

export function shareGalleryPhoto(photo) {
  return shareLink('gallery', photo.id, 'Check out this photo on Vishwasampada:', 'Vishwasampada photo');
}

export function buildBookShareUrl(bookId) {
  return buildShareUrl('book', bookId);
}

export function shareBook(book) {
  return shareLink('book', book.id, `Read "${book.title}" on Vishwasampada:`, book.title);
}
