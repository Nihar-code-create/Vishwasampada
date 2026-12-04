// Thin client for the same AWS backend (API Gateway + Lambda + Cognito +
// Aurora) the mobile app talks to — see lib/api.js in the root app, which
// this mirrors field-for-field so both clients stay interchangeable
// against one database. Session lives in localStorage instead of
// AsyncStorage; everything else (token refresh, request shape, error
// shape) is the same contract.
const BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
const SESSION_KEY = 'vs_web_session';
const REQUEST_TIMEOUT_MS = 32_000;

async function fetchWithTimeout(url, options) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err.name === 'AbortError') {
      throw Object.assign(new Error('Request timed out. Check your connection and try again.'), { status: 0 });
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

let cachedSession;
let sessionListeners = [];

export function onSessionChange(fn) {
  sessionListeners.push(fn);
  return () => {
    sessionListeners = sessionListeners.filter((f) => f !== fn);
  };
}

function notifyListeners() {
  sessionListeners.forEach((fn) => fn(cachedSession));
}

function decodeJwtPayload(token) {
  try {
    const payload = token.split('.')[1];
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(decodeURIComponent(escape(atob(base64))));
  } catch {
    return {};
  }
}

function persistSession(tokens) {
  if (!tokens) {
    cachedSession = null;
    localStorage.removeItem(SESSION_KEY);
    notifyListeners();
    return;
  }
  const claims = decodeJwtPayload(tokens.idToken);
  cachedSession = {
    idToken: tokens.idToken,
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken ?? cachedSession?.refreshToken,
    expiresAt: Date.now() + (tokens.expiresIn ?? 3600) * 1000,
    user: { id: claims.sub, email: claims.email },
  };
  localStorage.setItem(SESSION_KEY, JSON.stringify(cachedSession));
  notifyListeners();
}

export function loadSession() {
  if (cachedSession !== undefined) return cachedSession;
  const raw = localStorage.getItem(SESSION_KEY);
  cachedSession = raw ? JSON.parse(raw) : null;
  return cachedSession;
}

async function ensureFreshSession() {
  const session = loadSession();
  if (!session) return null;
  if (session.expiresAt - Date.now() > 60_000) return session;

  let res;
  try {
    res = await fetchWithTimeout(`${BASE_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: session.refreshToken }),
    });
  } catch {
    return session;
  }
  if (res.status === 401) {
    persistSession(null);
    return null;
  }
  if (!res.ok) return session;
  const tokens = await res.json();
  persistSession(tokens);
  return cachedSession;
}

async function request(path, { method = 'GET', body, auth = true } = {}) {
  if (!BASE_URL) {
    throw Object.assign(
      new Error('VITE_API_BASE_URL is not set — see web/.env.example.'),
      { status: 0 }
    );
  }
  const headers = { 'Content-Type': 'application/json' };
  if (auth) {
    const session = await ensureFreshSession();
    if (!session) throw Object.assign(new Error('Not signed in'), { status: 401 });
    headers.Authorization = `Bearer ${session.idToken}`;
  }
  const res = await fetchWithTimeout(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw Object.assign(
      new Error(`Server didn't return a valid response (status ${res.status}).`),
      { status: res.status, rawBody: text.slice(0, 500) }
    );
  }
  if (!res.ok) {
    throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { status: res.status, data });
  }
  return data;
}

// ---- auth ---------------------------------------------------------------

export async function apiSignUp(payload) {
  const tokens = await request('/auth/signup', { method: 'POST', body: payload, auth: false });
  persistSession(tokens);
  return cachedSession;
}

export async function apiSignIn({ email, password }) {
  const tokens = await request('/auth/signin', { method: 'POST', body: { email, password }, auth: false });
  persistSession(tokens);
  return cachedSession;
}

export function apiSignOut() {
  persistSession(null);
}

export const postForgotPasswordRequest = (email) =>
  request('/auth/forgot-password/request', { method: 'POST', body: { email }, auth: false });
export const postForgotPasswordVerify = (email, code) =>
  request('/auth/forgot-password/verify', { method: 'POST', body: { email, code }, auth: false });

// Signs in on the verified OTP alone, leaving the password as it was. The
// code is single-use on the server, so this and postForgotPasswordReset are
// mutually exclusive — whichever runs first spends it.
export async function postForgotPasswordSession(email, code) {
  const tokens = await request('/auth/forgot-password/session', {
    method: 'POST',
    body: { email, code },
    auth: false,
  });
  persistSession(tokens);
  return cachedSession;
}
// Resolves to a session when the backend returned one (it signs the user in
// with the password it just set), or to null when it only confirmed the
// change. Callers have to handle both: token issuance is best-effort on the
// server precisely so a failure there can't make a successful reset look
// like a failed one.
export async function postForgotPasswordReset(email, code, password) {
  const res = await request('/auth/forgot-password/reset', {
    method: 'POST',
    body: { email, code, password },
    auth: false,
  });
  if (!res?.idToken) return null;
  persistSession(res);
  return cachedSession;
}

// ---- profile --------------------------------------------------------------

export const getProfile = () => request('/profile');
export const patchProfile = (fields) => request('/profile', { method: 'PATCH', body: fields });
// Body is { base64, mimeType } — already cropped square and compressed
// by the caller (see lib/avatarImage.js), same contract the native app's
// AccountPage uses.
export const postProfileAvatarPhoto = (body) => request('/profile/avatar-photo', { method: 'POST', body });

// ---- schools (public, used by the sign-up occupation step) ---------------

export const getSchools = (q) => request(`/schools?query=${encodeURIComponent(q)}`, { auth: false });

// ---- content: books / gallery / videos / services -------------------------

// Browsing works signed out. These four lists have a public twin on the
// API (the /public/* block in the Lambda) which is a *separate* route,
// because an API Gateway route that allows anonymous callers carries no
// JWT context at all — so a signed-in visitor has to keep using the
// authenticated path or the response loses every per-user flag
// (hasAccess, hasDownloadAccess, freeForMod, gift prices).
//
// Reading, downloading and watching are not here: those stay
// authenticated, which is what turns a signed-out click into a prompt to
// sign in rather than a silent failure.
const browse = (path) => (loadSession() ? request(path) : request(`/public${path}`, { auth: false }));

export const getBooks = () => browse('/books');
// Every category any book currently uses — books carry free text with no
// lookup table behind them, so this is the whole vocabulary there is.
export const getBookCategories = () => request('/books/categories');
export const getGalleryPhotos = () => browse('/gallery/photos');
export const getVideos = () => browse('/videos');
export const getQuoteOfDay = () => request('/quote-of-day');
export const getServices = () => request('/services');

// ---- mod uploads: books / videos / gallery — mirrors lib/api.js in the
// root app field-for-field against the same endpoints, so content added
// here shows up in the app too (and vice versa).

export const postBookPresign = (body) => request('/books/presign', { method: 'POST', body });
export const postBook = (body) => request('/books', { method: 'POST', body });
export const patchBook = (id, body) => request(`/books/${id}`, { method: 'PATCH', body });
// Takes the book's row, its editions and its S3 objects with it. Purchases
// already made are not refunded or revoked — the access rows simply cascade
// away with the book, same as deleting a bundle.
export const deleteBook = (id) => request(`/books/${id}`, { method: 'DELETE' });
// The mod-set order of the whole library, which listBooks then sorts by
// for everyone. `orderedIds` must name every book the server has — it
// answers 409 if the list changed underneath the drag.
export const postBooksReorder = (orderedIds) =>
  request('/books/reorder', { method: 'POST', body: { orderedIds } });

export const postVideoPresign = (body) => request('/videos/presign', { method: 'POST', body });
export const postVideo = (body) => request('/videos', { method: 'POST', body });

export const postGalleryPhoto = (body) => request('/gallery/photos', { method: 'POST', body });

// ---- books: read/buy/download — mirrors lib/api.js in the root app
// field-for-field against the same endpoints, so a book bought or
// downloaded here shows up as owned in the app too. Open Books.jsx's
// handleRead/handleBuy/handleDownload/handleBuyDownload for the client-side
// flow this feeds into (Razorpay checkout via lib/razorpay.js).

// `language` picks which edition to open (see book_editions in
// aws/schema.sql). Omitted means the book's primary language, which is what
// the mobile app and every pre-editions caller sends — and what the server
// falls back to if the language asked for is not published.
export const postOpenBook = (id, language) =>
  request(`/books/${id}/open`, { method: 'POST', body: language ? { language } : {} });
export const postBookOrder = (id) => request(`/books/${id}/order`, { method: 'POST' });
export const postBookVerify = (id, body) => request(`/books/${id}/verify`, { method: 'POST', body });
export const postBookDownloadOrder = (id) => request(`/books/${id}/download-order`, { method: 'POST' });
export const postBookDownloadVerify = (id, body) => request(`/books/${id}/download-verify`, { method: 'POST', body });
// Same `language` convention as postOpenBook: one download purchase covers
// every edition, and the entitlement is never spent, so this can be called
// again for another language (or the same one) as often as the buyer likes.
export const postDownloadBook = (id, language) =>
  request(`/books/${id}/download`, { method: 'POST', body: language ? { language } : {} });

// ---- videos: watch/buy — the same read/buy pair the books above use,
// against /videos/:id/{open,order,verify}. openVideo returns every clip
// of the video already signed (a single video is just a one-clip one),
// which is what lets components/VideoPlayerModal.jsx play it here rather
// than sending people to the Play Store listing.

export const postOpenVideo = (id) => request(`/videos/${id}/open`, { method: 'POST' });
export const postVideoOrder = (id) => request(`/videos/${id}/order`, { method: 'POST' });
export const postVideoVerify = (id, body) => request(`/videos/${id}/verify`, { method: 'POST', body });

// ---- mod tools: the user directory and the revenue summary, the same
// two screens the app puts behind Settings. Every one of these is also
// gated server-side (isAdmin / canBrowseUsers in the Lambda), so hiding
// the pages from non-mods here is only about not showing a door that
// won't open.

export const getAdminUsers = (q) => request(`/admin/users${q ? `?query=${encodeURIComponent(q)}` : ''}`);
export const patchUserRole = (id, role) => request(`/admin/users/${id}`, { method: 'PATCH', body: { role } });
export const postUserRestriction = (id, body) => request(`/admin/users/${id}/restriction`, { method: 'POST', body });
export const getRevenueSummary = () => request('/admin/revenue');
export const getRevenueDetail = (category) => request(`/admin/revenue/${category}`);
// Every individual successful payment, newest first, across all
// categories — the ledger to reconcile against the Razorpay dashboard.
export const getRevenueTransactions = () => request('/admin/revenue/transactions');

// ---- donations. The list is public (a running total and the donors'
// names, never their amounts — see listDonations in the Lambda); giving
// needs a signed-in caller, same order/verify pair as everything else.

export const getDonations = () => request('/donations', { auth: false });
// The mod's view of the same page — the settings, the figure the table
// actually adds up to, and the donor list even while it is private.
// Separate from getDonations because that route carries no authorizer
// (so a visitor can see the total), which means no caller is
// identifiable on it.
export const getDonationAdmin = () => request('/donations/settings');
export const postDonationOrder = (body) => request('/donations/order', { method: 'POST', body });
export const postDonationVerify = (body) => request('/donations/verify', { method: 'POST', body });
export const patchDonationSettings = (body) => request('/donations/settings', { method: 'PATCH', body });

// ---- book bundles ----------------------------------------------------------
// A bundle is a mod-assembled set of existing books sold for one discounted
// price (see book_bundles in aws/schema.sql). Buying one grants ordinary
// per-book access, so after a verified payment every /books path behaves as
// if each book had been bought on its own.
export const getBookBundles = () => browse('/book-bundles');
export const postBookBundle = (body) => request('/book-bundles', { method: 'POST', body });
export const deleteBookBundle = (id) => request(`/book-bundles/${id}`, { method: 'DELETE' });
export const postBundleOrder = (id) => request(`/book-bundles/${id}/order`, { method: 'POST' });
export const postBundleVerify = (id, body) => request(`/book-bundles/${id}/verify`, { method: 'POST', body });
export const postBundleDownloadOrder = (id) => request(`/book-bundles/${id}/download-order`, { method: 'POST' });
export const postBundleDownloadVerify = (id, body) =>
  request(`/book-bundles/${id}/download-verify`, { method: 'POST', body });

export const postRegisterForService = (id) => request(`/services/${id}/register`, { method: 'POST' });
export const deleteUnregisterFromService = (id) => request(`/services/${id}/register`, { method: 'DELETE' });

// ---- notifications ---------------------------------------------------------
// Same notifications/notification_reads rows the app reads — a notification
// a mod sends from the app (or a future website admin screen) shows up here
// too, and marking it read here marks it read for the app as well.

export const getNotifications = () => request('/notifications');
export const postMarkNotificationRead = (id) => request(`/notifications/${id}/read`, { method: 'POST' });

// ---- addresses (kept under the backend's /shop/addresses path — just a
// route namespace, the underlying `addresses` table was never Shop-
// specific, so nothing backend-side needed to change when Shop itself
// was removed) -------------------------------------------------------------

export const getAddresses = () => request('/shop/addresses');
export const postAddress = (body) => request('/shop/addresses', { method: 'POST', body });
export const patchAddress = (id, body) => request(`/shop/addresses/${id}`, { method: 'PATCH', body });
export const deleteAddressApi = (id) => request(`/shop/addresses/${id}`, { method: 'DELETE' });

// ---- book cart checkout — add several books to a cart, pay for the
// whole thing in one Razorpay charge (unlike postBookOrder above, which
// pays for exactly one book). Replaces the old merchandise Shop's
// pay-on-delivery cart/orders.

export const postBookCartOrder = (body) => request('/books/cart-order', { method: 'POST', body });
export const postBookCartVerify = (body) => request('/books/cart-verify', { method: 'POST', body });
export const getMyBookCartOrders = () => request('/books/cart-orders');

// ---- redeem codes — mod-created flat-₹-off codes, optionally entered at
// book-cart checkout (see postBookCartOrder's `redeemCode` field above).

export const postRedeemCode = (body) => request('/redeem-codes', { method: 'POST', body });
