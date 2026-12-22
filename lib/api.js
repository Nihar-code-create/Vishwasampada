// Thin client for the AWS backend (API Gateway + Lambda + Cognito) that
// replaced Supabase. Owns session storage and token refresh; every other
// lib/*.js file calls the request helpers here instead of talking to
// fetch/AsyncStorage directly.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getBaseUrl } from './serverConfig';

const SESSION_KEY = 'vs_session';
// The backend's own Aurora Serverless auto-pause/resume retry (db.mjs) can
// legitimately take up to ~15s of backoff on a cold request, and the Lambda
// itself (Career Planner's Gemini call) runs up to a 28s function timeout
// behind a 30s API Gateway integration timeout — this stays above both
// rather than the client giving up on a request the server is still about
// to finish (and, for Career Planner, would otherwise spend credits for nothing).
const REQUEST_TIMEOUT_MS = 32_000;

// Neither fetch call below had a timeout — a stalled connection (flaky
// network, DNS hiccup) left the caller's promise unresolved forever, which
// showed up as a page's loading spinner spinning indefinitely with no error
// ever surfacing. This aborts and rejects with a clear error instead.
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

// Used by the splash screen (see IntroAnimation/App.js) to confirm the AWS
// backend — specifically the database behind it, not just that API Gateway
// answers — is actually reachable before letting the app in. Short its own
// timeout: this gets called repeatedly in a retry loop, so a single slow
// attempt shouldn't block the next one for the full 32s request timeout.
const HEALTH_CHECK_TIMEOUT_MS = 10_000;

export async function pingServerHealth() {
  const baseUrl = await getBaseUrl();
  if (!baseUrl) return false;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), HEALTH_CHECK_TIMEOUT_MS);
  try {
    const res = await fetch(`${baseUrl}/health`, { signal: controller.signal });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

let cachedSession = null;
let sessionListeners = [];

function notifyListeners() {
  sessionListeners.forEach((fn) => fn(cachedSession));
}

export function onSessionChange(fn) {
  sessionListeners.push(fn);
  return () => {
    sessionListeners = sessionListeners.filter((f) => f !== fn);
  };
}

function decodeJwtPayload(token) {
  try {
    const payload = token.split('.')[1];
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const json = decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => '%' + c.charCodeAt(0).toString(16).padStart(2, '0'))
        .join('')
    );
    return JSON.parse(json);
  } catch {
    return {};
  }
}

async function persistSession(tokens) {
  if (!tokens) {
    cachedSession = null;
    await AsyncStorage.removeItem(SESSION_KEY);
    notifyListeners();
    return;
  }
  const claims = decodeJwtPayload(tokens.idToken);
  cachedSession = {
    idToken: tokens.idToken,
    accessToken: tokens.accessToken,
    // A refresh may return no new refreshToken; keep the previous one.
    refreshToken: tokens.refreshToken ?? cachedSession?.refreshToken,
    expiresAt: Date.now() + (tokens.expiresIn ?? 3600) * 1000,
    user: { id: claims.sub, email: claims.email },
  };
  await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(cachedSession));
  notifyListeners();
}

export async function loadSession() {
  if (cachedSession) return cachedSession;
  const raw = await AsyncStorage.getItem(SESSION_KEY);
  cachedSession = raw ? JSON.parse(raw) : null;
  return cachedSession;
}

async function ensureFreshSession() {
  const session = await loadSession();
  if (!session) return null;
  // Refresh a bit before actual expiry so in-flight calls don't race it.
  if (session.expiresAt - Date.now() > 60_000) return session;

  const baseUrl = await getBaseUrl();
  let res;
  try {
    res = await fetchWithTimeout(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: session.refreshToken }),
    });
  } catch {
    // A network blip/timeout talking to the refresh endpoint isn't proof
    // the refresh token is bad — keep the user signed in and let whichever
    // request triggered this fail on its own, instead of wiping the
    // session over a flaky connection.
    return session;
  }
  if (res.status === 401) {
    // Only the server explicitly saying this refresh token is invalid
    // means the user is actually signed out — see refreshSession in the
    // Lambda, which reserves 401 for that and uses another status for any
    // other (transient) failure.
    await persistSession(null);
    return null;
  }
  if (!res.ok) {
    return session;
  }
  const tokens = await res.json();
  await persistSession(tokens);
  return cachedSession;
}

async function request(path, { method = 'GET', body, auth = true } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth) {
    const session = await ensureFreshSession();
    if (!session) throw Object.assign(new Error('Not signed in'), { status: 401 });
    headers.Authorization = `Bearer ${session.idToken}`;
  }
  const baseUrl = await getBaseUrl();
  if (!baseUrl) throw Object.assign(new Error('Server URL is not set'), { status: 0 });
  const res = await fetchWithTimeout(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    // Not actually our API responding — a wrong/unreachable server URL, a
    // captive portal, a proxy, or AWS infra in front of it (API Gateway,
    // CloudFront) returning its own HTML/plain-text page. Surface that
    // plainly instead of letting the raw "Unexpected character" SyntaxError
    // reach the UI, which just looks like a broken login with no clue why.
    throw Object.assign(
      new Error(`Server at ${baseUrl} didn't return a valid response (status ${res.status}). Check the server address is correct.`),
      { status: res.status, rawBody: text.slice(0, 500) }
    );
  }
  if (!res.ok) {
    throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { status: res.status, data });
  }
  return data;
}

// ---- auth -------------------------------------------------------------

export async function apiSignUp(payload) {
  const tokens = await request('/auth/signup', { method: 'POST', body: payload, auth: false });
  await persistSession(tokens);
  return cachedSession;
}

export async function apiSignIn({ email, password }) {
  const tokens = await request('/auth/signin', { method: 'POST', body: { email, password }, auth: false });
  await persistSession(tokens);
  return cachedSession;
}

export async function apiSignOut() {
  await persistSession(null);
}

export const postForgotPasswordRequest = (email) =>
  request('/auth/forgot-password/request', { method: 'POST', body: { email }, auth: false });
export const postForgotPasswordVerify = (email, code) =>
  request('/auth/forgot-password/verify', { method: 'POST', body: { email, code }, auth: false });
export const postForgotPasswordReset = (email, code, password) =>
  request('/auth/forgot-password/reset', { method: 'POST', body: { email, code, password }, auth: false });

// ---- profile ------------------------------------------------------------

export const getProfile = () => request('/profile');
export const patchProfile = (fields) => request('/profile', { method: 'PATCH', body: fields });
export const postProfileAvatarPhoto = (body) => request('/profile/avatar-photo', { method: 'POST', body });

// ---- schools --------------------------------------------------------------
// Search is public (no auth) — the sign-up form's school picker runs
// before an account, let alone a session, exists. Managing schools
// (create/delete/aliases) is mod-only, under /admin/schools like every
// other admin-managed resource.

export const getSchools = (query) => request(`/schools?query=${encodeURIComponent(query)}`, { auth: false });

export const getAdminSchools = (query) => request(`/admin/schools${query ? `?query=${encodeURIComponent(query)}` : ''}`);
export const postAdminSchool = (body) => request('/admin/schools', { method: 'POST', body });
export const patchAdminSchool = (id, body) => request(`/admin/schools/${id}`, { method: 'PATCH', body });
export const deleteAdminSchoolApi = (id) => request(`/admin/schools/${id}`, { method: 'DELETE' });
export const postAdminSchoolAlias = (schoolId, alias) =>
  request(`/admin/schools/${schoolId}/aliases`, { method: 'POST', body: { alias } });
export const deleteAdminSchoolAlias = (schoolId, aliasId) =>
  request(`/admin/schools/${schoolId}/aliases/${aliasId}`, { method: 'DELETE' });

// ---- streak -------------------------------------------------------------

export const getStreak = () => request('/streak');
export const postStreakWin = () => request('/streak/win', { method: 'POST' });

// ---- strict mode ----------------------------------------------------------

export const getStrictModeAppsApi = () => request('/strict-mode-apps');
export const postStrictModeApp = (body) => request('/strict-mode-apps', { method: 'POST', body });
export const patchStrictModeApp = (id, body) => request(`/strict-mode-apps/${id}`, { method: 'PATCH', body });
export const deleteStrictModeAppApi = (id) => request(`/strict-mode-apps/${id}`, { method: 'DELETE' });
export const getStrictModePinApi = () => request('/strict-mode-pin');
export const putStrictModePin = (pin) => request('/strict-mode-pin', { method: 'PUT', body: { pin } });
export const postVerifyStrictModePin = (pin) => request('/strict-mode-pin/verify', { method: 'POST', body: { pin } });

// ---- notifications --------------------------------------------------------

export const getUsers = (query) => request(`/users${query ? `?query=${encodeURIComponent(query)}` : ''}`);
export const getUserProfileApi = (id) => request(`/users/${id}/profile`);

// ---- admin: user management ------------------------------------------------

export const getAdminUsers = () => request('/admin/users');
export const patchAdminUserRole = (id, role) => request(`/admin/users/${id}`, { method: 'PATCH', body: { role } });
export const deleteAdminUserApi = (id) => request(`/admin/users/${id}`, { method: 'DELETE' });
export const patchAdminUserRestriction = (id, body) => request(`/admin/users/${id}/restriction`, { method: 'PATCH', body });

export const getTutorRequests = () => request('/admin/tutor-requests');
export const patchTutorRequest = (id, action) => request(`/admin/tutor-requests/${id}`, { method: 'PATCH', body: { action } });

export const getNotifications = () => request('/notifications');
export const getSentNotifications = () => request('/notifications/sent');
export const postNotification = (body) => request('/notifications', { method: 'POST', body });
export const patchNotification = (id, body) => request(`/notifications/${id}`, { method: 'PATCH', body });
export const deleteNotificationApi = (id) => request(`/notifications/${id}`, { method: 'DELETE' });
export const deleteAllNotificationsApi = () => request('/notifications', { method: 'DELETE' });
export const postNotificationRead = (id) => request(`/notifications/${id}/read`, { method: 'POST' });

// ---- home banner ------------------------------------------------------

export const getHomeBannerApi = () => request('/home-banner');
export const getHomeBannerAdminApi = () => request('/admin/home-banner');
export const postHomeBanner = (body) => request('/home-banner', { method: 'POST', body });
export const deleteHomeBannerApi = () => request('/home-banner', { method: 'DELETE' });

// ---- consult psychologist -------------------------------------------------

export const getConsultRequestsApi = () => request('/consult-requests');
export const postConsultRequest = (body) => request('/consult-requests', { method: 'POST', body });
export const postClearConsultRequest = (id) => request(`/consult-requests/${id}/clear`, { method: 'POST' });

// ---- suggestions --------------------------------------------------------

export const getSuggestionsApi = () => request('/suggestions');
export const postSuggestionApi = (body) => request('/suggestions', { method: 'POST', body });
export const postClearSuggestion = (id) => request(`/suggestions/${id}/clear`, { method: 'POST' });

// ---- content reports ----------------------------------------------------
// The in-app report/flag channel (see components/ReportContentDialog.js).
// Posting is open to any signed-in user; reading and clearing the queue is
// mod-only, enforced server-side in listReports/clearReport.

export const postReportApi = (body) => request('/reports', { method: 'POST', body });
export const getReportsApi = () => request('/admin/reports');
export const postClearReport = (id) => request(`/admin/reports/${id}/clear`, { method: 'POST' });

// ---- gallery ----------------------------------------------------------

export const getGalleryPhotosApi = () => request('/gallery/photos');
// No account needed to look at the gallery at all.
export const getPublicGalleryPhotosApi = () => request('/public/gallery/photos', { auth: false });
export const postGalleryPhoto = (body) => request('/gallery/photos', { method: 'POST', body });
export const postGalleryPhotosReorder = (body) => request('/gallery/photos/reorder', { method: 'POST', body });
export const deleteGalleryPhotoApi = (id) => request(`/gallery/photos/${id}`, { method: 'DELETE' });

// ---- books --------------------------------------------------------------

export const getBooksApi = () => request('/books');
// Browsing the library (covers, titles, categories, prices) needs no
// account — only actually reading/downloading/buying does.
export const getPublicBooksApi = () => request('/public/books', { auth: false });
export const getBookCategoriesApi = () => request('/books/categories');
export const postRenameBookCategory = (body) => request('/books/categories/rename', { method: 'POST', body });
export const postBook = (body) => request('/books', { method: 'POST', body });
export const postBookPresign = (body) => request('/books/presign', { method: 'POST', body });
export const postBooksReorder = (body) => request('/books/reorder', { method: 'POST', body });
export const postOpenBook = (id) => request(`/books/${id}/open`, { method: 'POST' });
// Google Play Billing. Google requires its own billing system for digital
// content bought inside the Android app, so these are the only purchase
// routes the app calls. The server still serves the Razorpay equivalents
// for the web app and for the flows Play's policy exempts (physical book
// delivery, the shop, donations, consultations) — none of which the app
// has a screen for.
export const postBookPlayOrder = (id) => request(`/books/${id}/play-order`, { method: 'POST' });
export const postBookPlayVerify = (id, body) => request(`/books/${id}/play-verify`, { method: 'POST', body });
export const postBookDownloadPlayOrder = (id) => request(`/books/${id}/play-download-order`, { method: 'POST' });
export const postBookDownloadPlayVerify = (id, body) => request(`/books/${id}/play-download-verify`, { method: 'POST', body });
export const postDownloadBook = (id) => request(`/books/${id}/download`, { method: 'POST' });
export const patchBook = (id, body) => request(`/books/${id}`, { method: 'PATCH', body });
export const deleteBookApi = (id) => request(`/books/${id}`, { method: 'DELETE' });

// ---- book bundles ---------------------------------------------------------

export const getBookBundlesApi = () => request('/book-bundles');
export const getPublicBookBundlesApi = () => request('/public/book-bundles', { auth: false });
export const postBundlePlayOrder = (id) => request(`/book-bundles/${id}/play-order`, { method: 'POST' });
export const postBundlePlayVerify = (id, body) => request(`/book-bundles/${id}/play-verify`, { method: 'POST', body });
export const postBundleDownloadPlayOrder = (id) => request(`/book-bundles/${id}/play-download-order`, { method: 'POST' });
export const postBundleDownloadPlayVerify = (id, body) =>
  request(`/book-bundles/${id}/play-download-verify`, { method: 'POST', body });

// ---- videos ---------------------------------------------------------------

export const getVideosApi = () => request('/videos');
// Browsing the video list (covers, titles, prices) needs no account —
// only actually watching does.
export const getPublicVideosApi = () => request('/public/videos', { auth: false });
export const getVideoCategoriesApi = () => request('/videos/categories');
export const postRenameVideoCategory = (body) => request('/videos/categories/rename', { method: 'POST', body });
export const postVideo = (body) => request('/videos', { method: 'POST', body });
export const postVideoPresign = (body) => request('/videos/presign', { method: 'POST', body });
export const postVideoPlayOrder = (id) => request(`/videos/${id}/play-order`, { method: 'POST' });
export const postVideoPlayVerify = (id, body) => request(`/videos/${id}/play-verify`, { method: 'POST', body });
export const postOpenVideo = (id) => request(`/videos/${id}/open`, { method: 'POST' });
export const getVideoClipsApi = (id) => request(`/videos/${id}/clips`);
export const patchVideo = (id, body) => request(`/videos/${id}`, { method: 'PATCH', body });
export const deleteVideoApi = (id) => request(`/videos/${id}`, { method: 'DELETE' });

// ---- services ---------------------------------------------------------

export const getServicesApi = () => request('/services');
// Browsing what services exist needs no account — only requesting/
// registering for one does.
export const getPublicServicesApi = () => request('/public/services', { auth: false });
export const postService = (body) => request('/services', { method: 'POST', body });
export const postServicePresign = (body) => request('/services/presign', { method: 'POST', body });
export const postServiceRegister = (id) => request(`/services/${id}/register`, { method: 'POST' });
export const deleteServiceRegister = (id) => request(`/services/${id}/register`, { method: 'DELETE' });
export const patchService = (id, body) => request(`/services/${id}`, { method: 'PATCH', body });
export const deleteServiceApi = (id) => request(`/services/${id}`, { method: 'DELETE' });
export const postServicesReorder = (body) => request('/services/reorder', { method: 'POST', body });
export const getServiceRegistrationsApi = (id) => request(`/services/${id}/registrations`);

// ---- events ---------------------------------------------------------

export const getEventsApi = () => request('/events');
// Browsing what events exist needs no account — only participating does.
export const getPublicEventsApi = () => request('/public/events', { auth: false });
export const postEvent = (body) => request('/events', { method: 'POST', body });
export const postEventPresign = (body) => request('/events/presign', { method: 'POST', body });
export const patchEvent = (id, body) => request(`/events/${id}`, { method: 'PATCH', body });
export const deleteEventApi = (id) => request(`/events/${id}`, { method: 'DELETE' });
export const postEventSubmit = (id, body) => request(`/events/${id}/submit`, { method: 'POST', body });
export const getEventSubmissionsApi = (id) => request(`/events/${id}/submissions`);
export const getEventSurveyResultsApi = (id) => request(`/events/${id}/survey-results`);
export const postEventRun = (id, body) => request(`/events/${id}/run`, { method: 'POST', body });
export const patchEventLeaderboard = (id, body) => request(`/events/${id}/leaderboard`, { method: 'PATCH', body });
export const getEventLeaderboardApi = (id) => request(`/events/${id}/leaderboard`);
export const getEventMyResultApi = (id) => request(`/events/${id}/my-result`);

// ---- account --------------------------------------------------------------

export const postDeleteAccount = (password) => request('/account/delete', { method: 'POST', body: { password } });
export const postChangePassword = (currentPassword, newPassword) =>
  request('/account/change-password', { method: 'POST', body: { currentPassword, newPassword } });

// ---- career planner -----------------------------------------------------

export const getCareerPlannerStatusApi = () => request('/career-planner/status');
export const postCareerPlannerGenerate = (body) => request('/career-planner/generate', { method: 'POST', body });
export const getCareerPlannerHistoryApi = () => request('/career-planner/history');
export const postCareerPlannerCreditsPlayOrder = (body) => request('/career-planner/credits/play-order', { method: 'POST', body });
export const postCareerPlannerCreditsPlayVerify = (body) => request('/career-planner/credits/play-verify', { method: 'POST', body });
export const postCareerPlannerGift = (body) => request('/admin/career-planner/gifts', { method: 'POST', body });
export const getCareerPlannerPendingGiftApi = () => request('/career-planner/gifts/pending');
export const postClaimCareerPlannerGift = (id) => request(`/career-planner/gifts/${id}/claim`, { method: 'POST' });
export const postContentGift = (body) => request('/admin/content-gifts', { method: 'POST', body });

export const getGeminiQuotaApi = () => request('/admin/gemini-quota');
export const patchGeminiQuotaApi = (dailyQuota) => request('/admin/gemini-quota', { method: 'PATCH', body: { dailyQuota } });

export const getAwsUsageApi = () => request('/admin/aws-usage');
export const patchAwsBudgetApi = (monthlyBudgetUsd) =>
  request('/admin/aws-budget', { method: 'PATCH', body: { monthlyBudgetUsd } });

export const getRevenueSummaryApi = () => request('/admin/revenue');
export const getRevenueDetailApi = (category) => request(`/admin/revenue/${category}`);

// ---- director quotes ------------------------------------------------------

export const getQuoteOfDayApi = () => request('/quote-of-day');
export const getMyDirectorQuotesApi = () => request('/director-quotes');
export const postDirectorQuote = (quoteText) => request('/director-quotes', { method: 'POST', body: { quoteText } });
export const patchDirectorQuote = (quoteId, quoteText) =>
  request(`/director-quotes/${quoteId}`, { method: 'PATCH', body: { quoteText } });
export const deleteDirectorQuoteApi = (quoteId) => request(`/director-quotes/${quoteId}`, { method: 'DELETE' });
