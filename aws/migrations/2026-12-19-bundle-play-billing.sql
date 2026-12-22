-- Google Play Billing for book bundles: play_purchases and play_products
-- only allowed book/video/career-credit categories so far — bundles (sold
-- through Razorpay on the web, now also through Play on Android) need
-- 'bundle_purchase' and 'bundle_download' added to both check constraints.
-- payment_orders already allows these two (see
-- 2026-12-01-donations.sql), so only the two Play-specific tables need it.
-- Every statement is idempotent, so re-running it is harmless.

do $$
begin
  alter table play_purchases drop constraint if exists play_purchases_category_check;
  alter table play_purchases add constraint play_purchases_category_check
    check (category in ('book_purchase', 'book_download', 'video_purchase', 'career_credits',
                         'bundle_purchase', 'bundle_download'));

  alter table play_products drop constraint if exists play_products_category_check;
  alter table play_products add constraint play_products_category_check
    check (category in ('book_purchase', 'book_download', 'video_purchase', 'career_credits',
                         'bundle_purchase', 'bundle_download'));
end $$;
