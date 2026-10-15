// Thin client for the AWS backend (API Gateway + Lambda + Cognito) that
// replaced Supabase. Owns session storage and token refresh; every other
// lib/*.js file calls the request helpers here instead of talking to
// fetch/AsyncStorage directly.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getBaseUrl } from './serverConfig';

const SESSION_KEY = 'vs_session';
// The backend's own Aurora Serverless auto-pause/resume retry (db.mjs) can
// legitimately take up to ~15s of backoff on a cold request, so this stays
// comfortably above that rather than racing it.
const REQUEST_TIMEOUT_MS = 25_000;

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
  const res = await fetchWithTimeout(`${baseUrl}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken: session.refreshToken }),
  });
  if (!res.ok) {
    await persistSession(null);
    return null;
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

// ---- profile ------------------------------------------------------------

export const getProfile = () => request('/profile');
export const patchProfile = (fields) => request('/profile', { method: 'PATCH', body: fields });
export const postProfileAvatarPhoto = (body) => request('/profile/avatar-photo', { method: 'POST', body });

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

// ---- gallery ----------------------------------------------------------

export const getGalleryPhotosApi = () => request('/gallery/photos');
export const postGalleryPhoto = (body) => request('/gallery/photos', { method: 'POST', body });
export const deleteGalleryPhotoApi = (id) => request(`/gallery/photos/${id}`, { method: 'DELETE' });

// ---- books --------------------------------------------------------------

export const getBooksApi = () => request('/books');
export const postBook = (body) => request('/books', { method: 'POST', body });
export const postBookPresign = (body) => request('/books/presign', { method: 'POST', body });
export const postOpenBook = (id) => request(`/books/${id}/open`, { method: 'POST' });
export const postBookOrder = (id) => request(`/books/${id}/order`, { method: 'POST' });
export const postBookVerify = (id, body) => request(`/books/${id}/verify`, { method: 'POST', body });
export const patchBook = (id, body) => request(`/books/${id}`, { method: 'PATCH', body });
export const deleteBookApi = (id) => request(`/books/${id}`, { method: 'DELETE' });

// ---- videos ---------------------------------------------------------------

export const getVideosApi = () => request('/videos');
export const postVideo = (body) => request('/videos', { method: 'POST', body });
export const postVideoPresign = (body) => request('/videos/presign', { method: 'POST', body });
export const postVideoOrder = (id) => request(`/videos/${id}/order`, { method: 'POST' });
export const postVideoVerify = (id, body) => request(`/videos/${id}/verify`, { method: 'POST', body });
export const postOpenVideo = (id) => request(`/videos/${id}/open`, { method: 'POST' });
export const getVideoClipsApi = (id) => request(`/videos/${id}/clips`);
export const patchVideo = (id, body) => request(`/videos/${id}`, { method: 'PATCH', body });
export const deleteVideoApi = (id) => request(`/videos/${id}`, { method: 'DELETE' });

// ---- services ---------------------------------------------------------

export const getServicesApi = () => request('/services');
export const postService = (body) => request('/services', { method: 'POST', body });
export const postServicePresign = (body) => request('/services/presign', { method: 'POST', body });
export const postServiceRegister = (id) => request(`/services/${id}/register`, { method: 'POST' });
export const deleteServiceRegister = (id) => request(`/services/${id}/register`, { method: 'DELETE' });
export const patchService = (id, body) => request(`/services/${id}`, { method: 'PATCH', body });
export const deleteServiceApi = (id) => request(`/services/${id}`, { method: 'DELETE' });
export const postServicesReorder = (body) => request('/services/reorder', { method: 'POST', body });
export const getServiceRegistrationsApi = (id) => request(`/services/${id}/registrations`);

// ---- alarm sounds (Water Reminders) ----------------------------------------

export const getAlarmSoundsApi = () => request('/alarm-sounds');
export const postAlarmSound = (body) => request('/alarm-sounds', { method: 'POST', body });
export const postAlarmSoundPresign = (body) => request('/alarm-sounds/presign', { method: 'POST', body });
export const deleteAlarmSoundApi = (id) => request(`/alarm-sounds/${id}`, { method: 'DELETE' });

// ---- account --------------------------------------------------------------

export const postDeleteAccount = (password) => request('/account/delete', { method: 'POST', body: { password } });
