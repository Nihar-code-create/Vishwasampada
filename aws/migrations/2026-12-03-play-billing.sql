-- Google Play Billing: the schema the Android app's purchase flows need
-- alongside the existing Razorpay ones. The web app (and the app's own
-- policy-exempt flows — the physical book cart, the shop, donations and
-- services) keep paying through Razorpay untouched, so nothing here
-- replaces a Razorpay column; it only makes room for a second provider.
-- Every statement is idempotent, so re-running it is harmless.

-- payment_orders was written assuming Razorpay was the only way to pay.
-- A Play purchase has no order id at all until the user actually completes
-- checkout (Play mints the token on its own side), so the column has to
-- stop being mandatory, and a `provider` discriminator has to exist before
-- the revenue dashboard can tell the two kinds of row apart.
alter table payment_orders alter column razorpay_order_id drop not null;
alter table payment_orders add column if not exists provider text not null default 'razorpay';
alter table payment_orders add column if not exists play_purchase_token text;

do $$
begin
  alter table payment_orders drop constraint if exists payment_orders_provider_check;
  alter table payment_orders add constraint payment_orders_provider_check
    check (provider in ('razorpay', 'play'));

  -- Exactly one provider reference per row: a Razorpay row needs its order
  -- id, a Play row is created before any token exists and gets one at
  -- verify time. Without this a row could silently carry neither.
  alter table payment_orders drop constraint if exists payment_orders_reference_check;
  alter table payment_orders add constraint payment_orders_reference_check
    check (
      (provider = 'razorpay' and razorpay_order_id is not null)
      or provider = 'play'
    );
end $$;

create index if not exists idx_payment_orders_play_token
  on payment_orders(play_purchase_token) where play_purchase_token is not null;

-- =====================================================================
-- PLAY PURCHASES: one row per Play purchaseToken that was verified and
-- granted. This is the replay guard — Play hands the same token to the
-- client on every queryPurchases() call until it's consumed, and a
-- malicious client can post it back as many times as it likes, so the
-- unique token is what stops a single payment unlocking more than the one
-- thing it paid for. `acknowledged` tracks the mandatory Play
-- acknowledgement (unacknowledged purchases are auto-refunded by Google
-- after 3 days) so a failure to acknowledge can be retried rather than
-- silently losing the sale.
-- =====================================================================
create table if not exists play_purchases (
  purchase_token text primary key,
  user_id uuid not null references users(id) on delete cascade,
  product_id text not null,
  category text not null check (category in ('book_purchase', 'book_download', 'video_purchase', 'career_credits')),
  -- Null for career_credits, which buys a credit pack rather than a row
  -- in books/videos — mirrors payment_orders.reference_id.
  reference_id uuid,
  amount numeric(10, 2) not null,
  -- Play's own order identifier, kept for reconciliation against the
  -- Play Console revenue reports and for issuing refunds.
  play_order_id text,
  acknowledged boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_play_purchases_user on play_purchases(user_id, created_at desc);
create index if not exists idx_play_purchases_unacked on play_purchases(acknowledged) where not acknowledged;

-- =====================================================================
-- PLAY PRODUCTS: the mapping between a priced book/video and the Play
-- Console one-time product that sells it. Admins set an arbitrary rupee
-- price, so the product is created/updated on Play through the Developer
-- API; this table records what price Play was last told about, so an
-- unchanged price costs no API call (Play enforces a 7,200 modifications
-- per hour quota across the whole app).
--
-- `purchase_option_id` is the per-price option within the product. A
-- gifted discount or a changed list price adds another option rather than
-- rewriting the existing one, so a user who was quoted the old price can
-- still pay it, and verify can tell which price was actually authorised.
-- =====================================================================
create table if not exists play_products (
  product_id text not null,
  purchase_option_id text not null,
  category text not null check (category in ('book_purchase', 'book_download', 'video_purchase', 'career_credits')),
  reference_id uuid,
  amount numeric(10, 2) not null check (amount > 0),
  synced_at timestamptz not null default now(),
  primary key (product_id, purchase_option_id)
);

create index if not exists idx_play_products_reference on play_products(category, reference_id);
