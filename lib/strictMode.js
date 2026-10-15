import {
  deleteStrictModeAppApi,
  getStrictModeAppsApi,
  getStrictModePinApi,
  patchProfile,
  patchStrictModeApp,
  postStrictModeApp,
  postVerifyStrictModePin,
  putStrictModePin,
} from './api';
import { syncBlockedApps } from './strictModeNative';

export async function getStrictModeApps(_userId) {
  try {
    const { data } = await getStrictModeAppsApi();
    return { data, error: null };
  } catch (error) {
    console.error('getStrictModeApps: failed to load apps', error);
    return { data: [], error };
  }
}

export async function addStrictModeApp(_userId, { packageName, appLabel, dailyLimitMinutes }) {
  try {
    const { data } = await postStrictModeApp({ packageName, appLabel, dailyLimitMinutes });
    return { data, error: null };
  } catch (error) {
    console.error('addStrictModeApp: failed to add app', error);
    return { data: null, error };
  }
}

export async function updateStrictModeAppLimit(id, dailyLimitMinutes) {
  try {
    await patchStrictModeApp(id, { dailyLimitMinutes });
    return { error: null };
  } catch (error) {
    console.error('updateStrictModeAppLimit: failed to update limit', error);
    return { error };
  }
}

// Fully blocks the app from opening at all. Can only be undone by removing
// the app from Strict Mode entirely (removeStrictModeApp) — there's no
// "unrestrict" path back to a time limit from here.
export async function restrictStrictModeApp(id) {
  try {
    await patchStrictModeApp(id, { restricted: true });
    return { error: null };
  } catch (error) {
    console.error('restrictStrictModeApp: failed to restrict app', error);
    return { error };
  }
}

export async function removeStrictModeApp(id) {
  try {
    await deleteStrictModeAppApi(id);
    return { error: null };
  } catch (error) {
    console.error('removeStrictModeApp: failed to remove app', error);
    return { error };
  }
}

export async function setStrictModeEnabled(_userId, enabled) {
  try {
    await patchProfile({ strictModeEnabled: enabled });
    return { error: null };
  } catch (error) {
    console.error('setStrictModeEnabled: failed to update profile', error);
    return { error };
  }
}

// Whether the user has ever set a Strict Mode PIN, without exposing the PIN
// itself to the caller.
export async function hasStrictModePin(_userId) {
  try {
    const { hasPin } = await getStrictModePinApi();
    return { hasPin, error: null };
  } catch (error) {
    console.error('hasStrictModePin: failed to check pin', error);
    return { hasPin: false, error };
  }
}

export async function setStrictModePin(_userId, pin) {
  try {
    await putStrictModePin(pin);
    return { error: null };
  } catch (error) {
    console.error('setStrictModePin: failed to set pin', error);
    return { error };
  }
}

// Compares the given PIN server-side and only ever returns a boolean, so the
// real PIN never has to round-trip into app state to be checked.
export async function verifyStrictModePin(_userId, pin) {
  try {
    const { valid } = await postVerifyStrictModePin(pin);
    return { valid, error: null };
  } catch (error) {
    console.error('verifyStrictModePin: failed to load pin', error);
    return { valid: false, error };
  }
}

// Re-fetches the current Strict Mode app list and pushes it (plus the
// master enabled switch) into the native AccessibilityService's storage.
// Called whenever the enabled flag changes, and on app start, so
// enforcement stays correct even when the Strict Mode dialog isn't open.
export async function syncStrictModeToNative(enabled) {
  try {
    const { data } = await getStrictModeAppsApi();
    syncBlockedApps(enabled, data);
  } catch (error) {
    console.error('syncStrictModeToNative: failed to sync', error);
  }
}
