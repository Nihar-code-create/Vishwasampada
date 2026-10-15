// Lets the installed APK be pointed at any backend at runtime instead of
// baking EXPO_PUBLIC_API_BASE_URL in at build time. On first launch the app
// asks the user for their API base URL (e.g. a local-network/"localhost"
// address such as http://192.168.1.5:3000 while developing the backend) and
// remembers it in AsyncStorage; lib/api.js reads it through getBaseUrl().
// Users can change it later from Account > Server URL without reinstalling.
import AsyncStorage from '@react-native-async-storage/async-storage';

const SERVER_URL_KEY = 'vs_server_base_url';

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

async function load() {
  if (cachedUrl !== undefined) return cachedUrl;
  if (!loadPromise) {
    loadPromise = AsyncStorage.getItem(SERVER_URL_KEY).then((stored) => {
      // EXPO_PUBLIC_API_BASE_URL still works as a fallback default (handy
      // for `expo start` during development); a value saved on-device
      // always takes priority over it.
      cachedUrl = stored ? normalize(stored) : (process.env.EXPO_PUBLIC_API_BASE_URL ? normalize(process.env.EXPO_PUBLIC_API_BASE_URL) : null);
      return cachedUrl;
    });
  }
  return loadPromise;
}

export async function getBaseUrl() {
  return load();
}

export async function hasBaseUrl() {
  return !!(await load());
}

export async function setBaseUrl(url) {
  const clean = normalize(url);
  await AsyncStorage.setItem(SERVER_URL_KEY, clean);
  cachedUrl = clean;
  loadPromise = Promise.resolve(clean);
  notifyListeners();
  return clean;
}

export async function clearBaseUrl() {
  await AsyncStorage.removeItem(SERVER_URL_KEY);
  cachedUrl = null;
  loadPromise = Promise.resolve(null);
  notifyListeners();
}
