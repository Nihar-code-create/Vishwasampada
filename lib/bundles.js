import {
  getBookBundlesApi,
  getPublicBookBundlesApi,
  postBundleDownloadPlayOrder,
  postBundleDownloadPlayVerify,
  postBundlePlayOrder,
  postBundlePlayVerify,
} from './api';

export async function fetchBundles() {
  try {
    const { bundles } = await getBookBundlesApi();
    return { bundles, error: null };
  } catch (error) {
    return { bundles: [], error };
  }
}

// Same list, reachable with no account — BundleShelf uses this for a
// signed-out visitor; buying still requires signing in first.
export async function fetchPublicBundles() {
  try {
    const { bundles } = await getPublicBookBundlesApi();
    return { bundles, error: null };
  } catch (error) {
    return { bundles: [], error };
  }
}

// Google Play Billing — the only purchase path the app offers for bundles,
// same as for individual books (see lib/books.js). Razorpay stays on the
// web app, which is the only place that still needs it for a bundle.
export async function createBundlePlayOrder(id) {
  try {
    const order = await postBundlePlayOrder(id);
    return { order, error: null };
  } catch (error) {
    return { order: null, error };
  }
}

export async function verifyBundlePlayPurchase(id, payload) {
  try {
    await postBundlePlayVerify(id, payload);
    return { error: null };
  } catch (error) {
    return { error };
  }
}

export async function createBundleDownloadPlayOrder(id) {
  try {
    const order = await postBundleDownloadPlayOrder(id);
    return { order, error: null };
  } catch (error) {
    return { order: null, error };
  }
}

export async function verifyBundleDownloadPlayPurchase(id, payload) {
  try {
    await postBundleDownloadPlayVerify(id, payload);
    return { error: null };
  } catch (error) {
    return { error };
  }
}
