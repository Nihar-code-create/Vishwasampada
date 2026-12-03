# Vishwasampada — website

React + Vite SPA that shares the exact same AWS backend (API Gateway + Lambda + Cognito + Aurora)
as the mobile app in the parent folder. One account works on both; books/gallery/videos/services/
notifications shown here come from the same database rows the app reads.

## Setup

```bash
npm install
cp .env.example .env   # fill in VITE_API_BASE_URL with the real API Gateway URL
npm run dev
```

`VITE_API_BASE_URL` is the same base URL the app's Account > Server URL screen points at — ask
whoever has the AWS console for the API Gateway invoke URL (no code in this repo exposes it; the
app stores it on-device at runtime rather than baking it in at build time — see `lib/serverConfig.js`
in the root app).

## Backend requirement: CORS

API Gateway needs this site's origin (its Netlify URL, and your custom domain once attached) added
to its CORS allowed origins — the Lambda itself doesn't set `Access-Control-Allow-Origin` (see the
comment on the `OPTIONS` handler in `aws/lambda/index.mjs`); that's entirely an API Gateway console
setting. Nothing in this repo can do that for you — it's a manual AWS console step, or a one-time
`aws apigatewayv2 update-api --cors-configuration ...` CLI call.

## Deploying

This folder is a self-contained Netlify site (`netlify.toml` + `public/_redirects` are already set
up, including the `/v/:id`, `/g/:id`, `/b/:id` deep-link shim this repo's `website/` folder used to
hold standalone — it's now just part of this app's `public/`). From this folder:

```bash
npm run build
netlify deploy --prod --dir dist
```

or connect this folder as the Netlify site's base directory via Netlify's GitHub integration.

## What's here vs. what's next

Phase 1 (this pass): theming (black/grey/lime, liquid glass, animated aurora backdrop), shared
sign-in/sign-up against Cognito, read-only Books/Gallery/Videos/Services browsing, notifications
(polled, same `notifications` table the app uses), and a Shop with a cart + checkout that creates
real orders (new `products`/`addresses`/`shop_orders`/`shop_order_items` tables — see the bottom of
`aws/schema.sql` and the `shop*` routes in `aws/lambda/index.mjs`; **you need to run that schema
migration and redeploy the Lambda before `/shop/*` works** — neither happens automatically from this
repo).

Not built yet / deliberately deferred:
- Paying for a Shop order online (Razorpay) — orders are recorded immediately, pay-on-delivery
  style, same way `placeOrder` in the Lambda comments it.
- A mod-facing admin screen for managing Shop orders (the `GET/PATCH /admin/shop/orders*` routes
  exist server-side already, just no UI here yet).
- Buying a paid book/video from the website itself — still shows price + "Open in app" for anything
  not already unlocked.
- A server-rendered/SEO pass, service worker/offline support, and an actual Lighthouse run (needs a
  real deployed URL).
