// Google Play Billing checkout — what every digital purchase in the
// Android app goes through (books, book downloads, videos, Career Planner
// credits), replacing the Razorpay sheet this app used to open. Google
// requires its own billing system for digital content bought inside the
// app, so the app no longer talks to Razorpay at all. Razorpay lives on in
// the web app, and on the server for the flows Play's policy exempts
// (physical book delivery, the shop, donations, consultations) — none of
// which the app has a screen for.
//
// The shape differs from Razorpay in one way worth knowing: Razorpay
// resolves the promise you opened the sheet with, while Play delivers the
// result to a global listener instead. The one-shot listener plumbing
// below is what turns that back into an awaitable call.

import { Platform } from 'react-native';

// Imported lazily so a JS bundle running against an older build — one
// without the native module compiled in — fails at the point of purchase
// with a clear message rather than crashing on import. The Razorpay
// integration this replaced loaded its module the same way, for the same
// reason.
let modulePromise = null;
function iap() {
  if (!modulePromise) modulePromise = import('expo-iap');
  return modulePromise;
}

// initConnection is idempotent but not free, and every purchase would
// otherwise pay for it. Cached as the promise rather than the result so
// two purchases started at once can't race into two connections; cleared
// on failure so a connection that failed once can be retried.
let connectionPromise = null;
async function connect() {
  if (!connectionPromise) {
    connectionPromise = (async () => {
      const { initConnection } = await iap();
      await initConnection();
    })().catch((error) => {
      connectionPromise = null;
      throw error;
    });
  }
  return connectionPromise;
}

export function playBillingSupported() {
  return Platform.OS === 'android';
}

// `cancelled` means the user dismissed the Play sheet themselves, which is
// worth staying silent about rather than showing a failure alert — the
// same distinction the old Razorpay error handling had to make, except
// Play reports it as a distinguishable error code rather than as prose.
export async function describePlayFailure(error) {
  try {
    const { isUserCancelledError, getUserFriendlyErrorMessage } = await iap();
    if (isUserCancelledError(error)) return { cancelled: true, detail: null };
    return { cancelled: false, detail: getUserFriendlyErrorMessage(error) || 'The payment did not go through.' };
  } catch {
    return { cancelled: false, detail: error?.message || 'The payment did not go through.' };
  }
}

// Opens the Play sheet for one product and resolves with the completed
// purchase.
//
// `purchaseOptionId` is the server's way of naming a price: a book carries
// one purchase option per price it has ever been sold at, so a user who
// was quoted a gifted discount pays that option while everyone else pays
// the list one. Play addresses those by offer token, not by price, so the
// matching token is looked up from the product here.
export async function purchasePlayProduct({ productId, purchaseOptionId, obfuscatedAccountId }) {
  if (!playBillingSupported()) {
    return { purchase: null, error: new Error('Purchases are only available in the Android app.') };
  }

  let module;
  try {
    module = await iap();
    await connect();
  } catch {
    return {
      purchase: null,
      error: new Error('Payments need an app update. Please try again after the app is updated.'),
    };
  }

  const { fetchProducts, requestPurchase, purchaseUpdatedListener, purchaseErrorListener } = module;

  let products;
  try {
    products = await fetchProducts({ skus: [productId], type: 'in-app' });
  } catch (error) {
    return { purchase: null, error };
  }

  // Play omits unknown SKUs rather than erroring, so an empty result means
  // the product hasn't propagated yet — new products take a few minutes to
  // reach devices after the server publishes them.
  const product = (products || []).find((candidate) => candidate.id === productId);
  if (!product) {
    return {
      purchase: null,
      error: new Error('This item is not available to buy just yet. Please try again in a few minutes.'),
    };
  }

  const offer = (product.discountOffers || []).find(
    (candidate) => candidate.purchaseOptionIdAndroid === purchaseOptionId
  );

  // Play reports the outcome through global listeners rather than through
  // requestPurchase's own promise, so the two are bridged here: whichever
  // listener fires first settles `result`, and both are torn down after.
  const subscriptions = [];
  const cleanup = () => {
    while (subscriptions.length) {
      try {
        subscriptions.pop().remove();
      } catch {
        // A listener that's already gone is not worth failing a completed
        // purchase over.
      }
    }
  };

  const result = new Promise((resolve) => {
    const settle = (value) => {
      cleanup();
      resolve(value);
    };
    subscriptions.push(
      purchaseUpdatedListener((purchase) => {
        // The listener is global, so a purchase restored from an earlier
        // session can arrive here mid-flow; only this product's is ours.
        if (purchase?.productId !== productId) return;
        settle({ purchase, error: null });
      }),
      purchaseErrorListener((error) => settle({ purchase: null, error }))
    );
  });

  try {
    await requestPurchase({
      type: 'in-app',
      request: {
        google: {
          skus: [productId],
          // Lets the server prove at verify time that this purchase
          // belongs to the signed-in user and not whoever replayed the
          // token. The server sends a keyed digest, never a raw user id.
          obfuscatedAccountId,
          ...(offer?.offerTokenAndroid ? { offerToken: offer.offerTokenAndroid } : {}),
        },
      },
    });
  } catch (error) {
    // A synchronous rejection means the sheet never opened, so no listener
    // will ever fire and `result` would hang forever.
    cleanup();
    return { purchase: null, error };
  }

  return await result;
}

// Called only once the server has verified the purchase and granted the
// content. Until this runs the purchase stays in Play's queue, and Google
// auto-refunds anything still unfinished after three days.
//
// `isConsumable` is what makes a credit pack re-buyable: a consumed token
// frees the SKU to be bought again, while a book stays owned forever.
export async function finishPlayPurchase(purchase, { consumable = false } = {}) {
  try {
    const { finishTransaction } = await iap();
    await finishTransaction({ purchase, isConsumable: consumable });
    return { error: null };
  } catch (error) {
    return { error };
  }
}

// The whole purchase, end to end, for all four digital flows: ask the
// server what may be bought and for how much, open the Play sheet, report
// the token back for verification, and only then finish the transaction.
//
// Callers supply the two server calls because that's all that differs
// between buying a book, a download, a video or a credit pack. Everything
// security-relevant stays on the server: `startOrder` decides the price,
// `verify` decides whether anything is granted.
//
// Returns `{ cancelled: true }` when the user simply backed out, which
// callers should treat as a non-event rather than an error.
export async function runPlayPurchase({ startOrder, verify, consumable = false }) {
  const { order, error: orderError } = await startOrder();
  if (orderError) return { result: null, cancelled: false, error: orderError };

  const { purchase, error: purchaseError } = await purchasePlayProduct({
    productId: order.productId,
    purchaseOptionId: order.purchaseOptionId,
    obfuscatedAccountId: order.obfuscatedAccountId,
  });
  if (purchaseError) {
    const { cancelled, detail } = await describePlayFailure(purchaseError);
    return { result: null, cancelled, error: cancelled ? null : new Error(detail) };
  }

  const { result, error: verifyError } = await verify({ purchaseToken: purchase.purchaseToken });
  if (verifyError) {
    // Deliberately not finished: the purchase stays in Play's queue so
    // unfinishedPlayPurchases can retry it, rather than being dropped
    // after the user has already paid.
    return { result: null, cancelled: false, error: verifyError };
  }

  await finishPlayPurchase(purchase, { consumable });
  return { result, cancelled: false, error: null };
}

// Purchases Play considers paid but that this app never finished —
// normally because the server verify call was interrupted between the
// user paying and the content being granted. Replayed on startup so a
// dropped connection doesn't cost someone a purchase they paid for.
export async function unfinishedPlayPurchases() {
  if (!playBillingSupported()) return [];
  try {
    await connect();
    const { getAvailablePurchases } = await iap();
    return (await getAvailablePurchases()) || [];
  } catch {
    return [];
  }
}
