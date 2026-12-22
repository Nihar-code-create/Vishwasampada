// Google Play Developer API client — the Play Billing counterpart to the
// inline Razorpay fetch() calls in index.mjs. Deliberately dependency-free
// (no googleapis package) for the same reason the Razorpay calls are: the
// Lambda bundle stays small and there is no SDK to keep current.
//
// Two jobs:
//   1. Keep Play's product catalog in step with the prices mods type into
//      the app. Play can only sell products that were defined ahead of
//      time, so every priced book/video gets its own one-time product.
//   2. Verify a purchase the client reports, since the client's word that
//      it paid is worth exactly as much as the Razorpay client's was.
//
// Note the casing trap in Google's own REST surface: `patch` lives at
// .../monetization/onetimeproducts/{id} (all lowercase) while every other
// method is .../monetization/oneTimeProducts/... — verified against the
// v3 discovery document, not guessed.

import crypto from 'node:crypto';

const PACKAGE_NAME = process.env.GOOGLE_PLAY_PACKAGE_NAME;
const SA_EMAIL = process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_EMAIL;
// Private keys can't carry real newlines through most env-var UIs, so the
// usual "\n" escaping is accepted and unescaped here.
const SA_PRIVATE_KEY = (process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_KEY || '').replace(/\\n/g, '\n');

// Play requires the regions version that the prices being written were
// authored against, so that adding new countries later can't silently
// change what an existing product costs. '2022/02' is the current
// published version; overridable without a code change if Google bumps it.
const REGIONS_VERSION = process.env.GOOGLE_PLAY_REGIONS_VERSION || '2022/02';

// The app sells in India only, matching the ₹ prices mods type in and the
// Razorpay orders these replace.
const REGION_CODE = 'IN';
const CURRENCY_CODE = 'INR';

const API_ROOT = 'https://androidpublisher.googleapis.com/androidpublisher/v3';
const SCOPE = 'https://www.googleapis.com/auth/androidpublisher';

export const PLAY_PACKAGE_NAME = PACKAGE_NAME;

// Mirrors the `!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET` guard every
// Razorpay handler opens with, so a stage without Play credentials fails
// with a clear message instead of a confusing 500 from the first fetch.
export function playConfigured() {
  return Boolean(PACKAGE_NAME && SA_EMAIL && SA_PRIVATE_KEY);
}

// ---- auth ---------------------------------------------------------------

// A service-account access token, cached for as long as it's valid. Lambda
// reuses a warm container across invocations, so this usually costs one
// token exchange per container rather than one per purchase.
let cachedToken = null; // { value, expiresAt }

function base64url(input) {
  return Buffer.from(input).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function accessToken() {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;

  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64url(
    JSON.stringify({
      iss: SA_EMAIL,
      scope: SCOPE,
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  );
  const signature = crypto
    .createSign('RSA-SHA256')
    .update(`${header}.${claims}`)
    .sign(SA_PRIVATE_KEY, 'base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${header}.${claims}.${signature}`,
    }),
  });
  const data = await res.json();
  if (!res.ok || !data.access_token) {
    throw new Error(`Play auth failed: ${data.error_description || data.error || res.status}`);
  }

  cachedToken = { value: data.access_token, expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000 };
  return cachedToken.value;
}

// ---- transport ----------------------------------------------------------

// Returns { ok, status, data }. Callers decide what a non-ok status means
// — a 404 from the product GET is an ordinary "not created yet", while a
// 404 from the purchase lookup means the token is bogus.
async function playFetch(path, { method = 'GET', query, body } = {}) {
  const token = await accessToken();
  const url = new URL(`${API_ROOT}${path}`);
  for (const [key, value] of Object.entries(query || {})) {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  }

  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  return { ok: res.ok, status: res.status, data };
}

function playError(data, fallback) {
  return data?.error?.message || fallback;
}

// ---- identifiers --------------------------------------------------------

// Play product IDs accept only lowercase letters, digits, underscores and
// periods — no hyphens — so a book's UUID can't be used verbatim. Dropping
// the dashes keeps it reversible and inside Play's 40-character limit
// ('bookdl_' + 32 hex = 39).
export function playProductId(prefix, uuid) {
  return `${prefix}_${String(uuid).replace(/-/g, '').toLowerCase()}`;
}

// One purchase option per distinct price, named after the price itself.
// A mod editing a book's price — or a gifted discount for one user — adds
// another option rather than rewriting the existing one, so anyone who was
// already quoted the old price can still complete that purchase, and
// verify can tell from the token exactly which price was charged.
export function playPurchaseOptionId(paise) {
  // Play's purchaseOptionId is a distinct ID namespace from productId: it
  // rejects underscores (productId allows them), accepting only lowercase
  // letters, digits and hyphens.
  return `p-${paise}`;
}

// Play forbids sending a raw account identifier, so the user id is sent as
// a keyed digest instead. Deterministic, so verify recomputes it and
// compares rather than storing a mapping. The service-account key doubles
// as the HMAC secret — it's guaranteed present whenever Play is configured
// and is already the most sensitive value this module holds.
export function obfuscatedAccountId(userId) {
  return crypto.createHmac('sha256', SA_PRIVATE_KEY).update(String(userId)).digest('hex').slice(0, 64);
}

// ---- catalog ------------------------------------------------------------

function moneyFromPaise(paise) {
  return {
    currencyCode: CURRENCY_CODE,
    units: String(Math.trunc(paise / 100)),
    nanos: (paise % 100) * 10_000_000,
  };
}

// Creates the one-time product if it's missing and makes sure it carries
// an active purchase option at exactly `paise`.
//
// `patch` replaces the whole purchaseOptions array rather than merging
// into it, so the product is read first and its existing options carried
// over — otherwise setting a gift price would silently delete the list
// price everyone else is mid-purchase on.
export async function ensurePlayPurchaseOption({ productId, paise, title, description }) {
  const purchaseOptionId = playPurchaseOptionId(paise);

  const existing = await playFetch(`/applications/${PACKAGE_NAME}/oneTimeProducts/${productId}`);
  if (!existing.ok && existing.status !== 404) {
    throw new Error(playError(existing.data, 'Could not read the Play product'));
  }

  const current = existing.ok ? existing.data : null;
  const options = Array.isArray(current?.purchaseOptions) ? current.purchaseOptions : [];
  const alreadyActive = options.some(
    (option) => option.purchaseOptionId === purchaseOptionId && option.state === 'ACTIVE'
  );

  // `state` is read-only on this resource (it moves only through
  // batchUpdateStates), so it's stripped from everything sent back.
  const kept = options
    .filter((option) => option.purchaseOptionId !== purchaseOptionId)
    .map(({ state, ...option }) => option);

  // Play exposes at most one "legacy compatible" option per product, which
  // is the one older query paths see. The first option created for a
  // product claims it; later price variants are offer-only.
  const isFirst = options.length === 0;

  const body = {
    packageName: PACKAGE_NAME,
    productId,
    listings: [
      {
        languageCode: 'en-US',
        // Play's own limits: 55 for the title, 200 for the description.
        title: String(title).slice(0, 55),
        description: String(description || title).slice(0, 200),
      },
    ],
    purchaseOptions: [
      ...kept,
      {
        purchaseOptionId,
        buyOption: { legacyCompatible: isFirst, multiQuantityEnabled: false },
        regionalPricingAndAvailabilityConfigs: [
          { regionCode: REGION_CODE, price: moneyFromPaise(paise), availability: 'AVAILABLE' },
        ],
      },
    ],
  };

  const patched = await playFetch(`/applications/${PACKAGE_NAME}/onetimeproducts/${productId}`, {
    method: 'PATCH',
    query: {
      allowMissing: true,
      updateMask: 'listings,purchaseOptions',
      'regionsVersion.version': REGIONS_VERSION,
      latencyTolerance: 'PRODUCT_UPDATE_LATENCY_TOLERANCE_LATENCY_SENSITIVE',
    },
    body,
  });
  if (!patched.ok) throw new Error(playError(patched.data, 'Could not publish the price to Play'));

  // A newly written option starts in DRAFT and can't be bought until it's
  // activated; re-activating an already-active one would only burn quota.
  if (!alreadyActive) {
    const activated = await playFetch(
      `/applications/${PACKAGE_NAME}/oneTimeProducts/${productId}/purchaseOptions:batchUpdateStates`,
      {
        method: 'POST',
        body: {
          requests: [
            {
              activatePurchaseOptionRequest: {
                packageName: PACKAGE_NAME,
                productId,
                purchaseOptionId,
                latencyTolerance: 'PRODUCT_UPDATE_LATENCY_TOLERANCE_LATENCY_SENSITIVE',
              },
            },
          ],
        },
      }
    );
    if (!activated.ok) throw new Error(playError(activated.data, 'Could not activate the price on Play'));
  }

  return { productId, purchaseOptionId };
}

// ---- purchases ----------------------------------------------------------

// The authoritative read of what the user actually bought. Everything the
// client sent is untrusted; only this response decides whether access is
// granted. Returns null when Play doesn't recognise the token at all.
export async function getPlayPurchase(purchaseToken) {
  const res = await playFetch(
    `/applications/${PACKAGE_NAME}/purchases/productsv2/tokens/${encodeURIComponent(purchaseToken)}`
  );
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(playError(res.data, 'Could not verify the purchase with Play'));

  const purchase = res.data;
  const lineItem = purchase?.productLineItem?.[0] ?? null;
  return {
    state: purchase?.purchaseStateContext?.purchaseState ?? null,
    acknowledged: purchase?.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED',
    accountId: purchase?.obfuscatedExternalAccountId ?? null,
    orderId: purchase?.orderId ?? null,
    productId: lineItem?.productId ?? null,
    purchaseOptionId: lineItem?.productOfferDetails?.purchaseOptionId ?? null,
    // Present only on licence-tester purchases; worth keeping so a test
    // buy can be told apart from real revenue in the mod dashboard.
    isTest: Boolean(purchase?.testPurchaseContext),
  };
}

// Mandatory within three days of purchase — Google auto-refunds and
// revokes anything still unacknowledged, which would leave a user holding
// access they no longer paid for.
export async function acknowledgePlayPurchase(productId, purchaseToken) {
  const res = await playFetch(
    `/applications/${PACKAGE_NAME}/purchases/products/${productId}/tokens/${encodeURIComponent(purchaseToken)}:acknowledge`,
    { method: 'POST', body: {} }
  );
  if (!res.ok) throw new Error(playError(res.data, 'Could not acknowledge the purchase with Play'));
}
