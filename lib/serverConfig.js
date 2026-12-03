// Resolves the backend base URL lib/api.js talks to, in priority order:
// a URL saved on-device (development only, via ServerUrlScreen / Account >
// Server URL), then EXPO_PUBLIC_API_BASE_URL, then PRODUCTION_API_BASE_URL.
//
// That last fallback is the important one: it is a plain committed
// constant, so a release build physically cannot ship without a backend.
// Previously the only source was EXPO_PUBLIC_API_BASE_URL, which comes from
// .env — a gitignored file. Any build where that didn't resolve shipped an
// app whose very first screen asked the user to type in an API address,
// which is an automatic Play review rejection ("app cannot be evaluated").
// The value is a public API Gateway endpoint, not a secret; it was already
// embedded in plaintext in every shipped JS bundle.
import AsyncStorage from '@react-native-async-storage/async-storage';

const SERVER_URL_KEY = 'vs_server_base_url';

export const PRODUCTION_API_BASE_URL = 'https://snbfrvqri5.execute-api.eu-north-1.amazonaws.com';

// Pointing the app at an arbitrary, user-typed host is a development
// affordance only. In a release build it would also mean shipping
// usesCleartextTraffic for the http:// LAN addresses it exists to accept,
// so the setup screen (and the Account > Server URL entry that clears the
// saved value) are both gated on this.
export const SERVER_URL_OVERRIDE_ENABLED = __DEV__;

let cachedUrl;
let loadPromise = null;
let listeners = [];

// Mirrors api.js's onSessionChange pattern — lets App.js react if the URL
// is ever cleared from Account > Server URL instead of only checking once
// on launch.
export function onBaseUrlChange(fn) {
  listeners.push(fn);
  return () => {
    listeners = listeners.filter((f) => f !== fn);
  };
}

function notifyListeners() {
  listeners.forEach((fn) => fn(cachedUrl));
}

// Strips a trailing slash so callers can safely do `${BASE_URL}/path`
// without ending up with a double slash.
function normalize(url) {
  return url.trim().replace(/\/+$/, '');
}

// A saved override only counts in development; everywhere else the build's
// own configured URL always wins, so a stale/unreachable address saved on a
// device can never brick the app.
function resolve(stored) {
  if (stored && SERVER_URL_OVERRIDE_ENABLED) return normalize(stored);
  if (process.env.EXPO_PUBLIC_API_BASE_URL) return normalize(process.env.EXPO_PUBLIC_API_BASE_URL);
  return PRODUCTION_API_BASE_URL;
}

async function load() {
  if (cachedUrl !== undefined) return cachedUrl;
  if (!loadPromise) {
    loadPromise = AsyncStorage.getItem(SERVER_URL_KEY).then((stored) => {
      cachedUrl = resolve(stored);
      return cachedUrl;
    });
  }
  return loadPromise;
}

export async function getBaseUrl() {
  return load();
}

// Whether App.js should show ServerUrlScreen before letting the app run.
// Always false in a release build — there is always a usable URL there, so
// a reviewer (or any user) never meets a "type in an API address" screen.
// In development it still appears when nothing has been configured at all.
export async function needsServerUrlSetup() {
  if (!SERVER_URL_OVERRIDE_ENABLED) return false;
  if (process.env.EXPO_PUBLIC_API_BASE_URL) return false;
  return !(await AsyncStorage.getItem(SERVER_URL_KEY));
}

export async function setBaseUrl(url) {
  const clean = normalize(url);
  await AsyncStorage.setItem(SERVER_URL_KEY, clean);
  cachedUrl = clean;
  loadPromise = Promise.resolve(clean);
  notifyListeners();
  return clean;
}
