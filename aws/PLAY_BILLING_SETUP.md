# Google Play Billing — setup

The code is in place; this is the configuration it needs, none of which
can live in the repo. Do these in order — the Lambda refuses to start a
purchase until step 4 is done, and returns a clear 503 rather than
failing oddly.

## Why this exists

Google Play requires its own billing system for digital content bought
inside an Android app. The app's four digital purchases — reading a book,
downloading one, a video, Career Planner credits — now go through Play.

Razorpay is untouched everywhere it's still allowed: the whole web app,
and the server routes for physical book delivery, the shop, donations and
consultations. Physical goods *must not* use Play Billing, so the book
cart and shop staying on Razorpay is a requirement, not a preference.
The Android app itself no longer calls Razorpay at all, and the
dependency has been removed from it.

## 0. Have a payments profile (merchant account)

Play Console → **Setup → Payments profile**. If it offers to *create* one,
you don't have it yet.

Nothing below works without this. An app with no merchant account can't
have in-app products at all — Play Console shows "Set up a merchant
account" where In-app products would be — so step 6 fails and no purchase
can complete.

Adding a **bank account** to that profile is a separate, later step: it's
only needed to receive payouts. Sales work without it; the earnings
accumulate in the payments centre and payouts are held until a verified
bank account exists.

## 1. Link the Play Developer API to a Google Cloud project

Play Console → **Setup → API access** → link (or create) a Cloud project.

## 2. Create a service account

In that Cloud project: **IAM & Admin → Service Accounts → Create**, then
**Keys → Add key → JSON**. Download the JSON once; it can't be
re-downloaded.

Back in Play Console → **Users and permissions**, invite the service
account's email and grant it, for this app:

- **View financial data** — required to read purchases
- **Manage orders and subscriptions** — required to acknowledge them
- **Manage store presence** — required to create products from prices

Permissions take a few minutes to propagate. A `401`/`403` from the API
right after granting them usually just means "not yet".

## 3. Enable the API

In the Cloud project, enable **Google Play Android Developer API**.

## 4. Set the Lambda environment variables

| Variable | Value |
| --- | --- |
| `GOOGLE_PLAY_PACKAGE_NAME` | `com.vishwasampada` |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_EMAIL` | `client_email` from the JSON key |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_KEY` | `private_key` from the JSON key |
| `GOOGLE_PLAY_REGIONS_VERSION` | optional; defaults to `2022/02` |

`GOOGLE_PLAY_SERVICE_ACCOUNT_KEY` may keep its `\n` escapes — the Lambda
unescapes them (`aws/lambda/play.mjs`). Paste the whole value including
the `-----BEGIN PRIVATE KEY-----` lines.

## 5. Run the database migration

```
aws/migrations/2026-12-03-play-billing.sql
```

Idempotent, so re-running it is harmless.

## 6. Publish the existing catalog to Play

Products are created automatically from then on — whenever a mod sets or
changes a price, the Lambda publishes it to Play. But books and videos
priced *before* this existed have no Play product yet, and the four
credit packs have no upload step to hang a sync off.

As a mod, once:

```
POST /admin/play/sync
```

It answers `{ attempted, published, failed }`. Anything in `failed`
didn't reach Play — check the Lambda logs for the reason.

## 7. Upload a build to a Play track

Play only sells products for an app that has a build on a track, and
devices only see products once they've propagated (minutes, occasionally
longer). The app must be built with `expo-iap` compiled in — a
development build or an EAS build, not Expo Go.

## 8. Test with a licence tester

Play Console → **Setup → Licence testing** → add the Google accounts that
should get test purchases. Testers buy for free and their purchases come
back flagged; `aws/lambda/play.mjs` surfaces that as `isTest` so test buys
can be told apart from real revenue.

In-app purchases **cannot be tested on an emulator** — a physical device
signed in as a licence tester is required.

## How prices map to Play

A mod types any rupee amount; Play can only sell products defined ahead
of time. So each priced item gets its own Play product, created through
the Developer API:

| Item | Play product |
| --- | --- |
| Book (read) | `book_<uuid without dashes>` |
| Book (download) | `bookdl_<uuid without dashes>` |
| Video | `video_<uuid without dashes>` |
| Credit pack | `credits_50`, `credits_100`, `credits_250`, `credits_500` |

Play product ids can't contain hyphens, which is why the UUID's are
stripped.

Within a product, each distinct price is a **purchase option** named
`p_<paise>` (₹120 → `p_12000`). Changing a price adds an option rather
than rewriting the existing one, so someone already quoted the old price
can still pay it — and a gifted discount is just another option. The
server tells the app which option to charge and checks at verify time
that the option actually paid is one it published.

## Known limits

- **Quota**: Play allows 7,200 catalog modifications per hour across the
  whole app. Normal mod activity is nowhere near this; a bulk re-pricing
  script could hit it.
- **Propagation**: a newly published price takes a few minutes to reach
  devices. Buying in that window shows "not available to buy just yet"
  rather than failing obscurely.
- **Credit packs are fixed.** Razorpay could charge any typed-in amount;
  Play cannot. To change the packs, edit `CREDIT_PACK_RUPEES` in
  `aws/lambda/index.mjs` *and* `CREDIT_PACKS` in
  `constants/careerPlannerModels.js` (they're kept in step by hand, and
  the server list is the authoritative one), then re-run step 6.
