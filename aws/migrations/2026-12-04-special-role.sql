-- Two unrelated constraint fixes that both have to land before the
-- Lambda in this commit will run. Every statement is idempotent, so
-- re-running the file is harmless.

-- =====================================================================
-- SPECIAL ROLE: a role a mod assigns from the Users page to someone who
-- gets the whole library for nothing — reading, downloading, videos,
-- bundles, the book cart and the shop — without ever being shown a
-- payment sheet. Same payment exemption a 'mod' already had, but with
-- none of the moderation powers: see hasFreeAccess() in the Lambda,
-- which is kept deliberately separate from isAdmin() so the two can
-- never drift into one another.
-- =====================================================================
do $$
begin
  if exists (select 1 from pg_constraint where conname = 'profiles_role_check') then
    alter table profiles drop constraint profiles_role_check;
  end if;
end $$;

alter table profiles add constraint profiles_role_check
  check (lower(role) in ('member', 'mod', 'teacher', 'student', 'cap_tutor', 'team_member', 'special'));

-- =====================================================================
-- BOOK CART: payment_orders.category is a closed set and 'book_cart' was
-- never added to it, even though createBookCartOrder has been writing
-- exactly that value since the cart shipped. Every website cart checkout
-- was therefore creating a real Razorpay order and then dying on the
-- constraint while recording it — a 500 to the buyer, after the order
-- existed at Razorpay but before they could pay. Adding the value is
-- what makes the cart work at all.
-- =====================================================================
do $$
begin
  alter table payment_orders drop constraint if exists payment_orders_category_check;
  alter table payment_orders add constraint payment_orders_category_check
    check (category in ('book_purchase', 'book_download', 'video_purchase',
                        'career_credits', 'bundle_purchase', 'bundle_download',
                        'donation', 'book_cart'));
end $$;
