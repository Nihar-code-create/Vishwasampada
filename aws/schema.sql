-- =====================================================================
-- Vishwasampada — Aurora PostgreSQL schema
-- =====================================================================
-- Auth lives in Cognito instead of a Supabase-managed auth.users, so this
-- schema owns a local `users` table (id = Cognito sub) that everything
-- else references. Row-level access control that Supabase enforced via
-- RLS policies is enforced in the Lambda API layer instead — this schema
-- has no RLS/policies. Every statement is idempotent (IF NOT EXISTS /
-- CREATE OR REPLACE), safe to run top-to-bottom on a fresh database or
-- re-run on one that already has some/all of it applied.
-- =====================================================================

create extension if not exists pgcrypto;

-- =====================================================================
-- USERS: one row per Cognito user, id = Cognito sub (uuid)
-- =====================================================================
create table if not exists users (
  id uuid primary key,
  email text not null unique,
  created_at timestamptz not null default now()
);

-- =====================================================================
-- PROFILES
-- =====================================================================
create table if not exists profiles (
  id uuid primary key references users(id) on delete cascade,
  full_name text,
  mobile_number text,
  country text,
  state text,
  city text,
  role text not null default 'member',
  pfp_number integer,
  current_streak integer not null default 0,
  last_streak_date date,
  strict_mode_pin text,
  strict_mode_enabled boolean not null default false,
  created_at timestamptz not null default now()
);

-- =====================================================================
-- NOTIFICATIONS
-- =====================================================================
-- Admin-authored notifications, either broadcast (recipient_id is null,
-- meaning "everyone") or aimed at one specific user.
create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references users(id) on delete cascade,
  recipient_id uuid references users(id) on delete cascade,
  message text not null,
  created_at timestamptz not null default now()
);

-- Per-user read tracking. Needed separately from `notifications` because a
-- single broadcast row (recipient_id is null) is read independently by many
-- different users, not just one.
create table if not exists notification_reads (
  notification_id uuid not null references notifications(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (notification_id, user_id)
);

-- =====================================================================
-- STRICT MODE: per-app daily limits
-- =====================================================================
-- One row per (user, app) the user has added to Strict Mode, with the
-- daily time limit (in minutes) they chose for it. Actually blocking the
-- app on-device past that limit happens natively on Android (Usage
-- Stats + an Accessibility Service / overlay) — this table is just the
-- synced source of truth for which apps + limits are configured.
create table if not exists strict_mode_apps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  package_name text not null,
  app_label text not null,
  daily_limit_minutes integer not null,
  created_at timestamptz not null default now(),
  unique (user_id, package_name)
);

-- Fully blocks an app from opening at all, regardless of daily_limit_minutes,
-- until the row is deleted (i.e. the app is removed from Strict Mode). Kept
-- as its own column rather than a magic daily_limit_minutes value so the
-- on-device enforcement side has an unambiguous flag to check first.
alter table strict_mode_apps add column if not exists restricted boolean not null default false;

create index if not exists idx_notifications_recipient on notifications(recipient_id);
create index if not exists idx_notification_reads_user on notification_reads(user_id);
create index if not exists idx_strict_mode_apps_user on strict_mode_apps(user_id);

-- =====================================================================
-- PROFILES: rename the default role from "user" to "member", and add
-- "teacher"/"student" as roles a mod can assign from the Users page.
-- =====================================================================
alter table profiles alter column role set default 'member';

update profiles set role = 'member' where lower(role) = 'user';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_role_check'
  ) then
    alter table profiles add constraint profiles_role_check
      check (lower(role) in ('member', 'mod', 'teacher', 'student'));
  end if;
end $$;

-- =====================================================================
-- PROFILES: occupation captured at sign-up, plus the extra fields it
-- implies (school for teacher/school-staff/student, class + roll number
-- for student), and CAP tutor verification state. A CAP tutor applicant
-- gets a "pending" row here immediately at sign-up with their ID photo;
-- a mod reviewing the Tutor Requests screen flips it to "verified"
-- (which also promotes profiles.role to 'cap_tutor') or "denied".
-- =====================================================================
alter table profiles add column if not exists occupation text;
alter table profiles add column if not exists school_name text;
alter table profiles add column if not exists school_class text;
alter table profiles add column if not exists roll_number text;
alter table profiles add column if not exists tutor_status text;
alter table profiles add column if not exists tutor_id_photo_key text;
alter table profiles add column if not exists tutor_requested_at timestamptz;

-- Drop whichever version of the check is currently live before the admin->mod
-- rename below — an older constraint permits 'admin' but not 'mod' (so it
-- would reject the update), while a freshly-added one permits 'mod' but not
-- 'admin' (so it would reject the *existing* 'admin' rows outright).
do $$
begin
  if exists (select 1 from pg_constraint where conname = 'profiles_role_check') then
    alter table profiles drop constraint profiles_role_check;
  end if;
end $$;

-- Rename the "admin" role to "mod" (same permissions, new name).
update profiles set role = 'mod' where lower(role) = 'admin';

alter table profiles add constraint profiles_role_check
  check (lower(role) in ('member', 'mod', 'teacher', 'student', 'cap_tutor'));

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_occupation_check'
  ) then
    alter table profiles add constraint profiles_occupation_check
      check (occupation is null or lower(occupation) in ('teacher', 'student', 'school_staff', 'cap_tutor', 'other'));
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_tutor_status_check'
  ) then
    alter table profiles add constraint profiles_tutor_status_check
      check (tutor_status is null or lower(tutor_status) in ('pending', 'verified', 'denied'));
  end if;
end $$;

create index if not exists idx_profiles_tutor_status on profiles(tutor_status) where tutor_status is not null;

-- =====================================================================
-- GALLERY: photos a mod uploads (to the GALLERY_BUCKET S3 bucket) that
-- every signed-in user sees in the Gallery tab.
-- =====================================================================
create table if not exists gallery_photos (
  id uuid primary key default gen_random_uuid(),
  s3_key text not null,
  uploaded_by uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists idx_gallery_photos_created_at on gallery_photos(created_at desc);

-- =====================================================================
-- BOOKS: PDFs a mod uploads (to the BOOKS_BUCKET S3 bucket) that every
-- signed-in user can browse under Read E Books. A book is either free
-- (is_free = true, price ignored) or has a custom price a user pays via
-- Razorpay to unlock — see createBookOrder/verifyBookPurchase in the
-- Lambda: a book_access 'purchase' row is only ever inserted there, after
-- the order is confirmed paid, so there's no in-app path to a paid book
-- without a real, verified payment.
-- =====================================================================
create table if not exists books (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  language text not null,
  is_free boolean not null default true,
  price numeric(10, 2),
  s3_key text not null,
  uploaded_by uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint books_price_check check (is_free or (price is not null and price > 0))
);

-- One row per (book, user) who has read (free book) or purchased (paid
-- book) it — first open records it, later opens are no-ops (see the
-- ON CONFLICT DO NOTHING in openBook). count(*) per book_id is the
-- "bought or read" number shown to every user.
create table if not exists book_access (
  book_id uuid not null references books(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  kind text not null check (kind in ('read', 'purchase')),
  created_at timestamptz not null default now(),
  primary key (book_id, user_id)
);

create index if not exists idx_books_created_at on books(created_at desc);
create index if not exists idx_book_access_book on book_access(book_id);

-- One row per (book, language): the same book's PDF and cover in another
-- language. Access stays on `books` — book_access/book_downloads are not
-- per-edition — so buying a book grants every language it is published in,
-- now and later.
--
-- books.language/s3_key/cover_key are kept as the primary edition rather
-- than moved here: the published mobile app reads them directly, and an
-- older install must keep working untouched. See
-- aws/migrations/2026-12-02-book-editions.sql for the full reasoning.
create table if not exists book_editions (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references books(id) on delete cascade,
  language text not null,
  s3_key text not null,
  cover_key text not null,
  -- Null falls back to books.description — see
  -- aws/migrations/2026-12-02-book-edition-descriptions.sql.
  description text,
  created_at timestamptz not null default now(),
  unique (book_id, language)
);

create index if not exists idx_book_editions_book on book_editions(book_id);

-- Square (1:1) cover image, shown in the book grid alongside the title.
-- Added not-null after the table already existed — safe only because the
-- table was emptied of pre-cover-support rows before this ran.
alter table books add column if not exists cover_key text;
alter table books alter column cover_key set not null;

-- =====================================================================
-- BOOKS: an optional download price, independent of is_free/price above
-- (which only gate reading the book in-app via openBook). Null means the
-- mod hasn't offered this book for download at all; a book can be free
-- (or paid) to read while still charging separately to download the PDF.
-- book_downloads mirrors book_access's insert-once shape but is its own
-- table rather than a third book_access.kind, because book_access's
-- primary key is (book_id, user_id) — one row per user per book — which
-- can't represent "has read access AND has download access" at once for
-- the same book.
-- =====================================================================
alter table books add column if not exists download_price numeric(10, 2);

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'books_download_price_check'
  ) then
    alter table books add constraint books_download_price_check
      check (download_price is null or download_price > 0);
  end if;
end $$;

-- One row per (book, user) who has paid to download a book's PDF. Only
-- ever inserted after a verified Razorpay payment — see
-- verifyBookDownload in the Lambda — so there's no in-app path to a
-- download without a real, verified payment, same guarantee book_access
-- gives reading.
create table if not exists book_downloads (
  book_id uuid not null references books(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (book_id, user_id)
);

create index if not exists idx_book_downloads_book on book_downloads(book_id);

-- =====================================================================
-- VIDEOS: a mod-uploaded "single" video or multi-clip "course", shown
-- under Exclusive Videos. Mirrors the books/book_access shape exactly —
-- free or priced (Razorpay checkout, same order/verify pattern as books),
-- with actual video/thumbnail files stored in BOOKS_BUCKET under
-- videos/, video-thumbnails/, video-covers/ prefixes (no dedicated bucket,
-- same S3 client + IAM permissions the book upload flow already has).
-- =====================================================================
create table if not exists videos (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  language text not null,
  is_free boolean not null default true,
  price numeric(10, 2),
  kind text not null check (kind in ('single', 'course')),
  cover_key text not null,
  uploaded_by uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint videos_price_check check (is_free or (price is not null and price > 0))
);

-- One row per clip in a video/course — a 'single' kind video has exactly
-- one row here; a 'course' kind has one row per uploaded clip, ordered by
-- `position`. Each clip has its own thumbnail (defaults to the clip's
-- first frame on the client, editable before upload) independent of the
-- video's own cover image.
create table if not exists video_clips (
  id uuid primary key default gen_random_uuid(),
  video_id uuid not null references videos(id) on delete cascade,
  title text not null,
  s3_key text not null,
  thumbnail_key text not null,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

-- Mirrors book_access exactly: one row per (video, user) who has watched
-- (free) or purchased (paid) it — grants access to every clip in the group,
-- not per-clip, since a course is bought/unlocked as a whole.
create table if not exists video_access (
  video_id uuid not null references videos(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  kind text not null check (kind in ('read', 'purchase')),
  created_at timestamptz not null default now(),
  primary key (video_id, user_id)
);

create index if not exists idx_videos_created_at on videos(created_at desc);
create index if not exists idx_video_clips_video on video_clips(video_id);
create index if not exists idx_video_access_video on video_access(video_id);

-- =====================================================================
-- SERVICES: a mod-created offering (class, consultation, etc.), shown
-- under Services on Home. Unlike books/videos there's no free tier —
-- every service has a cost, only *when* it's paid differs:
--   - pay_to_register: same Razorpay order/verify flow as books, a
--     service_registrations 'purchase' row is only ever inserted after
--     the order is confirmed paid.
--   - pay_after_registration: registering is free and immediate in-app;
--     the mod collects the cost outside the app afterward.
-- =====================================================================
create table if not exists services (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  cost numeric(10, 2) not null check (cost > 0),
  cost_type text not null check (cost_type in ('pay_to_register', 'pay_after_registration')),
  available boolean not null default true,
  cover_key text not null,
  created_by uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- One row per (service, user) who has registered — 'purchase' after a
-- verified Razorpay payment, 'register' for an immediate free
-- registration under pay_after_registration.
create table if not exists service_registrations (
  service_id uuid not null references services(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  kind text not null check (kind in ('purchase', 'register')),
  created_at timestamptz not null default now(),
  primary key (service_id, user_id)
);

create index if not exists idx_services_created_at on services(created_at desc);
create index if not exists idx_service_registrations_service on service_registrations(service_id);

-- =====================================================================
-- PROFILES: an optional custom profile photo, uploaded from the gallery
-- (cropped + compressed client-side). Takes precedence over pfp_number
-- when set — see Avatar.js and patchProfile/uploadProfilePhoto in the
-- Lambda, which keep the two mutually exclusive.
-- =====================================================================
alter table profiles add column if not exists pfp_key text;

-- =====================================================================
-- ALARM_SOUNDS: mod-uploaded ringtones for Water Reminders, shared with
-- every user (alongside the app's built-in presets in
-- constants/alarmSounds.js and each user's own device-uploaded sound,
-- which never leaves their AsyncStorage settings). Any signed-in user can
-- list these; only a mod can upload or delete one — same shape as
-- gallery_photos.
-- =====================================================================
-- =====================================================================
-- SERVICES: drop the Razorpay cost/cost_type/available model in favor of
-- three sections (service_type) a mod sorts a service into, each with one
-- of three action buttons (button_type) — 'request' is tracked in-app via
-- service_registrations; 'register'/'join_group' just open the mod-supplied
-- action_url (a Google Form / WhatsApp invite link) and aren't tracked.
-- =====================================================================
alter table services drop constraint if exists services_price_check;
alter table services drop column if exists cost;
alter table services drop column if exists cost_type;
alter table services drop column if exists available;

alter table services add column if not exists service_type text not null default 'live';
alter table services add column if not exists button_type text not null default 'request';
alter table services add column if not exists action_url text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'services_type_check') then
    alter table services add constraint services_type_check
      check (service_type in ('live', 'available', 'unavailable'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'services_button_type_check') then
    alter table services add constraint services_button_type_check
      check (button_type in ('request', 'register', 'join_group'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'services_action_url_check') then
    alter table services add constraint services_action_url_check
      check (button_type = 'request' or (action_url is not null and action_url <> ''));
  end if;
end $$;

-- Only ever meant 'purchase' vs the free 'register' path, both now gone —
-- a service_registrations row just means "tapped Request Service".
alter table service_registrations drop constraint if exists service_registrations_kind_check;
alter table service_registrations drop column if exists kind;

-- =====================================================================
-- SERVICES: mod-driven drag-to-reorder within a service_type section (see
-- GiveUpdateDialog-style "arrange mode" in ServicesPage/ServiceArrangeDialog).
-- Backfill preserves each section's current display order (newest first,
-- services' prior implicit sort) before position becomes the real order.
-- =====================================================================
alter table services add column if not exists position integer;

update services s set position = b.rn
from (
  select id, row_number() over (partition by service_type order by created_at desc) - 1 as rn
  from services
) b
where s.id = b.id and s.position is null;

alter table services alter column position set not null;
alter table services alter column position set default 0;

create index if not exists idx_services_type_position on services(service_type, position);

-- =====================================================================
-- PROFILES: public/private visibility, toggled from the top of Account.
-- Public (the default) means anyone can view the full profile via
-- GET /users/:id/profile; private means a plain member only sees the name
-- + avatar from that endpoint — a mod, or the profile's own owner, always
-- sees the full thing either way.
-- =====================================================================
alter table profiles add column if not exists is_public boolean not null default true;

-- =====================================================================
-- PROFILES: "team_member" role — same signed-in features as a member,
-- plus (alongside mod) seeing and clearing Consult Psychologist requests.
-- =====================================================================
do $$
begin
  if exists (select 1 from pg_constraint where conname = 'profiles_role_check') then
    alter table profiles drop constraint profiles_role_check;
  end if;
end $$;

alter table profiles add constraint profiles_role_check
  check (lower(role) in ('member', 'mod', 'teacher', 'student', 'cap_tutor', 'team_member'));

-- =====================================================================
-- CONSULT_REQUESTS: a "Consult a Psychologist" message any signed-in user
-- sends from the Consult Psychologist page's New Request form. Shown to
-- every team_member and mod under the Requests tab in Notifications,
-- until each of them individually clears it — consult_request_clears
-- hides it only for that one recipient, not for the other recipients or
-- the original sender.
-- =====================================================================
create table if not exists consult_requests (
  id uuid primary key default gen_random_uuid(),
  requested_by uuid not null references users(id) on delete cascade,
  full_name text not null,
  mobile_number text not null,
  problem text not null,
  created_at timestamptz not null default now()
);

create table if not exists consult_request_clears (
  request_id uuid not null references consult_requests(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  cleared_at timestamptz not null default now(),
  primary key (request_id, user_id)
);

create index if not exists idx_consult_requests_created_at on consult_requests(created_at desc);
create index if not exists idx_consult_request_clears_user on consult_request_clears(user_id);

-- =====================================================================
-- HOME_BANNER: a single mod-managed banner image shown below the streak
-- chip on Home to every signed-in user while now() falls inside
-- [starts_at, ends_at) — set by the mod when they upload it (a 12h/24h
-- preset, or a custom duration with an optional scheduled start). Uploading
-- a new one always replaces whatever's currently stored (see
-- deleteExistingHomeBanner in the Lambda), so at most one row ever exists.
-- =====================================================================
create table if not exists home_banner (
  id uuid primary key default gen_random_uuid(),
  s3_key text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  created_by uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- =====================================================================
-- STRICT MODE / SCREEN TIME: brought back. A prior migration (since
-- reverted) dropped strict_mode_apps and profiles.strict_mode_pin/
-- strict_mode_enabled on the theory the feature was gone for good; these
-- statements are idempotent re-adds so this file stays safe to run
-- top-to-bottom whether or not that drop ever executed against a given
-- database.
-- =====================================================================
create table if not exists strict_mode_apps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  package_name text not null,
  app_label text not null,
  daily_limit_minutes integer not null,
  created_at timestamptz not null default now(),
  unique (user_id, package_name)
);
alter table strict_mode_apps add column if not exists restricted boolean not null default false;
create index if not exists idx_strict_mode_apps_user on strict_mode_apps(user_id);

alter table profiles add column if not exists strict_mode_pin text;
alter table profiles add column if not exists strict_mode_enabled boolean not null default false;

-- =====================================================================
-- PASSWORD_RESET_CODES: the "Forgot password" flow's OTP state — one row
-- per email with an outstanding reset, overwritten on each new request.
-- code_hash is sha256(code), never the plaintext code; verified only
-- flips true after a correct code so /auth/forgot-password/reset can be
-- called without the code being guessable in the same request it was
-- confirmed in.
-- =====================================================================
create table if not exists password_reset_codes (
  email text primary key,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0,
  verified boolean not null default false,
  created_at timestamptz not null default now()
);

-- =====================================================================
-- CAREER_PLANNER (originally shipped as "Life Planner" — the tables kept
-- that name for a while after the rename; see the one-time migration
-- further below that moved an already-deployed database's data onto the
-- names below): a credits-based questionnaire sent to Gemini, rendered
-- client-side as a flow chart. Three model tiers (Vs Basic/Pro/Max) cost
-- different amounts of `credits`; a mod always generates for free. Usage
-- credits, generation history, Razorpay top-up idempotency, and
-- mod-granted gifts (which grant credits directly).
-- =====================================================================
create table if not exists career_planner_credits (
  user_id uuid primary key references users(id) on delete cascade,
  -- No free tier beyond this one-time signup bonus (see
  -- CAREER_PLANNER_SIGNUP_CREDITS in the Lambda) — every generation after
  -- that costs credits, for every model tier.
  credits integer not null default 250,
  updated_at timestamptz not null default now()
);

create table if not exists career_planner_generations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  input jsonb not null,
  result jsonb not null,
  -- Which model tier (vs_basic/vs_pro/vs_max) this generation used — null
  -- only for rows that predate model tiers entirely.
  model text,
  created_at timestamptz not null default now()
);

create index if not exists idx_career_planner_generations_user
  on career_planner_generations(user_id, created_at desc);

-- One row per confirmed Razorpay top-up, keyed by order id so a retried
-- verify call can never double-credit (mirrors the insert-once idea behind
-- book_access/video_access, just for an additive counter instead of a flag).
create table if not exists career_planner_topups (
  order_id text primary key,
  user_id uuid not null references users(id) on delete cascade,
  credits_added integer not null,
  created_at timestamptz not null default now()
);

-- Gifted and purchased credits share the same career_planner_credits.credits
-- pool — claiming a gift just adds to it, same as a completed Razorpay top-up.
create table if not exists career_planner_gifts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  granted_by uuid not null references users(id) on delete cascade,
  credits integer not null check (credits > 0),
  claimed boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_career_planner_gifts_user_claimed
  on career_planner_gifts(user_id, claimed);

-- =====================================================================
-- GEMINI_QUOTA_SETTINGS: a mod-entered approximation of their Gemini API
-- plan's daily request quota (Google's API has no endpoint that reports
-- this, so a mod reads it off their own AI Studio/Cloud Console and types
-- it in here) — paired with a live count of career_planner_generations rows
-- to show "used today / approx remaining" on the Gemini API settings
-- screen. `id` is always `true`, enforcing a single row the same way
-- home_banner's "replace what's there" logic keeps at most one row.
-- =====================================================================
create table if not exists gemini_quota_settings (
  id boolean primary key default true,
  daily_quota integer not null default 0,
  updated_by uuid references users(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- =====================================================================
-- PROFILES: mod-applied account restrictions. `blocked` is a permanent
-- lockout; `suspended_until` is a temporary one that just lapses on its
-- own once now() passes it — no scheduled job needed to "lift" it. Both
-- are enforced at signIn/refreshSession (see the Lambda), not per-request,
-- so an already-issued, still-valid token can keep working for up to its
-- own ~1h lifetime after a mod applies either — the next refresh is what
-- actually locks the user out.
-- =====================================================================
alter table profiles add column if not exists blocked boolean not null default false;
alter table profiles add column if not exists suspended_until timestamptz;

-- =====================================================================
-- GALLERY_PHOTOS: mod-driven drag-to-reorder, same shape as services'
-- position column above. Backfill preserves the prior newest-first order
-- before position becomes the real order; a newly uploaded photo always
-- gets a position below the current minimum so it lands at the front.
-- =====================================================================
alter table gallery_photos add column if not exists position integer;

update gallery_photos p set position = b.rn
from (
  select id, row_number() over (order by created_at desc) - 1 as rn
  from gallery_photos
) b
where p.id = b.id and p.position is null;

alter table gallery_photos alter column position set not null;
alter table gallery_photos alter column position set default 0;

-- =====================================================================
-- PROFILES: "school_director" occupation option, alongside teacher/
-- student/school_staff/cap_tutor/other.
-- =====================================================================
do $$
begin
  if exists (select 1 from pg_constraint where conname = 'profiles_occupation_check') then
    alter table profiles drop constraint profiles_occupation_check;
  end if;
end $$;

alter table profiles add constraint profiles_occupation_check
  check (occupation is null or lower(occupation) in ('teacher', 'student', 'school_staff', 'cap_tutor', 'school_director', 'other'));

-- =====================================================================
-- PROFILES: birthday. Captured once via the unquittable post-signup
-- dialog (can be edited later from Account). last_birthday_wished_year
-- makes the opportunistic "happy birthday" notification (fired the next
-- time the user's own profile loads on/after their birthday — there's no
-- scheduled job to fire it exactly at midnight, see NotificationsContext)
-- idempotent per year.
-- =====================================================================
alter table profiles add column if not exists date_of_birth date;
alter table profiles add column if not exists last_birthday_wished_year integer;

create index if not exists idx_gallery_photos_position on gallery_photos(position);

-- =====================================================================
-- ALARM_SOUNDS: removed. Water Reminders now ships a fixed set of bundled
-- ringtones (constants/alarmSounds.js) instead of mod-uploaded, server-
-- hosted ones — bundled sounds always work offline and need no signed-URL
-- fetch/cache. Dropping the table also deletes whatever ringtones were
-- already uploaded there; their S3 objects (under alarm-sounds/ in
-- BOOKS_BUCKET) are orphaned and can be cleaned up separately if desired.
-- =====================================================================
drop table if exists alarm_sounds;

-- =====================================================================
-- CAREER_PLANNER rename: one-time migration for a database that was
-- already running the old "Life Planner" tables (free_used/paid_credits,
-- gift `quantity` as a count of tries) before this file's CAREER_PLANNER
-- block above switched to creating career_planner_* directly. Every step
-- here is guarded on the OLD name/column still existing, so on a fresh
-- database (which never had the old names) this entire block is a no-op,
-- and on one that's already been migrated, re-running this file again
-- does nothing a second time either — both land on the create-table
-- block above's shape. (The one-time reset of every existing user's
-- balance to a flat 250 credits, per product decision, already happened
-- against the live database when this migration first ran and is
-- deliberately not repeated here — a reset belongs in history, not as a
-- standing statement that would re-fire on every future deploy.)
-- =====================================================================
do $$
begin
  if to_regclass('life_planner_credits') is not null then
    alter table life_planner_credits rename to career_planner_credits;
  end if;
  if to_regclass('life_planner_generations') is not null then
    alter table life_planner_generations rename to career_planner_generations;
  end if;
  if to_regclass('life_planner_topups') is not null then
    alter table life_planner_topups rename to career_planner_topups;
  end if;
  if to_regclass('life_planner_gifts') is not null then
    alter table life_planner_gifts rename to career_planner_gifts;
  end if;

  if to_regclass('idx_life_planner_generations_user') is not null then
    alter index idx_life_planner_generations_user rename to idx_career_planner_generations_user;
  end if;
  if to_regclass('idx_life_planner_gifts_user_claimed') is not null then
    alter index idx_life_planner_gifts_user_claimed rename to idx_career_planner_gifts_user_claimed;
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_name = 'career_planner_credits' and column_name = 'paid_credits'
  ) then
    alter table career_planner_credits add column if not exists credits integer not null default 0;
    update career_planner_credits set credits = paid_credits;
    alter table career_planner_credits drop column free_used;
    alter table career_planner_credits drop column paid_credits;
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_name = 'career_planner_gifts' and column_name = 'quantity'
  ) then
    alter table career_planner_gifts rename column quantity to credits;
  end if;
end $$;

-- Which model tier a generation used — null for rows generated before
-- model tiers existed at all.
alter table career_planner_generations add column if not exists model text;

-- =====================================================================
-- PROFILES: unique username. Nullable so existing accounts (created
-- before this existed) don't break on migration — UsernameGate (see the
-- client) forces them to pick one the next time they open the app, the
-- same way the post-signup flow forces a brand-new signup to pick one
-- right after birthday. Uniqueness is case-insensitive (two users can't
-- take "Nihar" and "nihar") via a unique index on lower(username) rather
-- than a plain unique constraint on the column itself; "no spaces" is
-- enforced alongside it as a check constraint so it holds regardless of
-- which code path writes the column.
-- =====================================================================
alter table profiles add column if not exists username text;

do $$
begin
  if exists (select 1 from pg_constraint where conname = 'profiles_username_no_spaces_check') then
    alter table profiles drop constraint profiles_username_no_spaces_check;
  end if;
end $$;

alter table profiles add constraint profiles_username_no_spaces_check
  check (username is null or username !~ '\s');

create unique index if not exists idx_profiles_username_lower on profiles (lower(username));

-- =====================================================================
-- SCHOOLS: a shared lookup table backing the sign-up school picker
-- (type-ahead search against this table) and school-targeted
-- notifications. Seeded from a Google Maps search per city; anyone can
-- add a missing one via "Not in the list? Add school" in the picker —
-- same trust level the freeform school_name text field already had, just
-- shared across accounts now instead of typed fresh every time. The
-- unique index is case-insensitive on (name, area) so "ZPHS Guntur" typed
-- two different ways by two different sign-ups doesn't create two rows
-- carrying different school_id values that notification-by-school would
-- then have to treat as different schools.
-- =====================================================================
create table if not exists schools (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  area text,
  city text,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists idx_schools_name_area_lower on schools (lower(name), lower(coalesce(area, '')));
create index if not exists idx_schools_name_lower on schools (lower(name));

-- =====================================================================
-- PROFILES: school_id is the new source of truth for "which school" —
-- used by notification targeting (see notifications.target_school_id
-- below) because it's a stable id rather than whatever text happened to
-- be typed. school_name/school_area stay alongside it as the denormalized
-- display copy (same reasoning as every other denormalized pair in this
-- schema): every existing read of school_name keeps working unchanged,
-- and school_area is the new "area below school name" shown wherever
-- school_name already is.
-- =====================================================================
alter table profiles add column if not exists school_id uuid references schools(id) on delete set null;
alter table profiles add column if not exists school_area text;

-- =====================================================================
-- NOTIFICATIONS: optional narrowing of a broadcast (recipient_id is
-- still null) by occupation and/or school. Both null is the original
-- "everyone" broadcast; either filter can be set alone or together.
-- Direct (recipient_id is not null) notifications are untouched — these
-- two columns only ever apply to the recipient_id IS NULL case.
-- =====================================================================
alter table notifications add column if not exists target_occupation text;
alter table notifications add column if not exists target_school_id uuid references schools(id) on delete set null;

-- =====================================================================
-- SCHOOLS: adding new schools is now mod-only (see /admin/schools in the
-- Lambda — the sign-up picker's own "add school" was removed, so schools
-- only ever get created from Settings now) and SCHOOL_ALIASES lets a mod
-- attach alternate names to one canonical school ("Sarada High School",
-- "Sarada Public School" -> the same "Sarada School" row) so searchSchools
-- matching an alias still returns the one canonical school_id rather than
-- letting each spelling become its own row. Cascades with its school —
-- an alias has no meaning once the school it points at is gone.
-- =====================================================================
create table if not exists school_aliases (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  alias text not null,
  created_at timestamptz not null default now()
);
create unique index if not exists idx_school_aliases_alias_lower on school_aliases (lower(alias));
create index if not exists idx_school_aliases_school_id on school_aliases (school_id);

-- =====================================================================
-- AWS_BUDGET_SETTINGS: a mod-set monthly spend ceiling, same singleton
-- shape as gemini_quota_settings above (id is always literal `true`, so
-- there's exactly one row). AWS doesn't expose "credits remaining" via a
-- simple API for this account type, so "money left" in Settings > AWS is
-- computed client-side as this minus AWS_USAGE_CACHE's actual spend —
-- not a real AWS credit balance.
-- =====================================================================
create table if not exists aws_budget_settings (
  id boolean primary key default true,
  monthly_budget_usd numeric not null default 0,
  updated_by uuid references users(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- =====================================================================
-- AWS_USAGE_CACHE: the last Cost Explorer lookup (actual USD spend for
-- `month`, plus the USD->INR rate used to display it) — each real
-- GetCostAndUsage call costs $0.01, so getAwsUsage only refetches when
-- this is missing, over an hour old, or from a previous month, rather
-- than on every Settings > AWS open. Singleton, same shape as above.
-- =====================================================================
create table if not exists aws_usage_cache (
  id boolean primary key default true,
  month text not null,
  spend_usd numeric not null,
  fx_rate numeric not null,
  fetched_at timestamptz not null default now()
);

-- =====================================================================
-- DIRECTOR QUOTES: school directors (profiles.occupation = 'school_director'
-- — self-declared at sign-up, same trust level as teacher/school_staff, no
-- mod approval needed) can deploy a quotation that goes into a shared FIFO
-- queue. One is promoted to "today's quote" per calendar day, oldest
-- submission first; each quote only ever gets one turn — once its day is
-- over it's deleted and the next one in the queue takes its place (see the
-- comment on director_quote_schedule below). A director can also edit or
-- delete any of their own queued quotes, including today's, before that
-- happens. director_display_name/director_school_name are the attribution
-- a director has chosen to show (asked once, editable any time via "Edit
-- details"), independent of their account's own full_name/school_name
-- since a director may want a different public byline than their account
-- identity.
-- =====================================================================
alter table profiles add column if not exists director_display_name text;
alter table profiles add column if not exists director_school_name text;

-- submitted_at carries full timestamp (incl. seconds) precision, so ordering
-- by it is exactly "whoever deployed first" with no tie-break needed.
create table if not exists director_quotes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  display_name text not null,
  school_name text not null,
  quote_text text not null,
  submitted_at timestamptz not null default now()
);
create index if not exists idx_director_quotes_submitted_at on director_quotes (submitted_at);
create index if not exists idx_director_quotes_user_id on director_quotes (user_id);

-- Log of which quote was promoted on which calendar day — kept separate
-- from director_quotes itself (rather than stamping a "shown_date" column
-- on that table) so the join in getOrAssignTodaysDirectorQuote stays a
-- plain lookup. Each quote gets exactly one turn: once a new calendar day
-- starts, getOrAssignTodaysDirectorQuote (the Lambda, the only writer)
-- deletes the quote that just finished its day from director_quotes
-- (cascading to its row here) before picking the next one in the queue, so
-- a quote never recurs. ON CONFLICT DO NOTHING guards concurrent
-- first-askers on the same day from assigning two different quotes to it.
create table if not exists director_quote_schedule (
  shown_date date primary key,
  quote_id uuid not null references director_quotes(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- =====================================================================
-- BOOKS: mod-driven drag-to-reorder, same shape as gallery_photos'
-- position column above. Backfill preserves the prior newest-first order
-- before position becomes the real order; a newly uploaded book always
-- gets a position below the current minimum so it lands at the front.
-- =====================================================================
alter table books add column if not exists position integer;

update books b set position = x.rn
from (
  select id, row_number() over (order by created_at desc) - 1 as rn
  from books
) x
where b.id = x.id and b.position is null;

alter table books alter column position set not null;
alter table books alter column position set default 0;

-- listBooks orders by this now, not created_at — same as the gallery's
-- index above.
create index if not exists idx_books_position on books(position);

-- =====================================================================
-- CONTENT_GIFTS: a mod can grant one specific user free or discounted
-- access to a book (read and/or download, independently) or video,
-- without them paying through Razorpay at all — see GiftUsersDialog and
-- postContentGift/listBooks/listVideos/createBookOrder/createVideoOrder/
-- createBookDownloadOrder in the Lambda.
--
-- A "free" gift is never stored here — it inserts straight into
-- book_access/video_access/book_downloads (the same row a real purchase
-- would, so access is indistinguishable from a paid one) and this table
-- stays untouched. A "discount" gift stores the one-off override price
-- here instead; it's picked up the next time that user is quoted a price
-- (listBooks/listVideos surface it so the UI can show the old price
-- struck through) and is consulted again — then deleted — the moment
-- they actually complete a Razorpay purchase at that price, so a gifted
-- discount is spent exactly once.
--
-- content_id intentionally has no foreign key: it points into books or
-- videos depending on content_type, and Postgres has no polymorphic FK —
-- existence is checked in the Lambda instead, the same way notifications'
-- sender/recipient columns are the only FK'd side of looser references
-- elsewhere in this schema.
-- =====================================================================
create table if not exists content_gifts (
  id uuid primary key default gen_random_uuid(),
  content_type text not null check (content_type in ('book', 'video')),
  content_id uuid not null,
  access_kind text not null check (access_kind in ('read', 'download')),
  user_id uuid not null references users(id) on delete cascade,
  granted_by uuid not null references users(id) on delete cascade,
  override_price numeric(10, 2) not null check (override_price > 0),
  created_at timestamptz not null default now(),
  unique (content_type, content_id, access_kind, user_id)
);

create index if not exists idx_content_gifts_lookup on content_gifts(content_type, content_id, user_id);

-- =====================================================================
-- PAYMENT_ORDERS: one row per Razorpay order created across every paid
-- flow (book purchase/download, video purchase, career planner credits),
-- inserted as 'pending' at order-creation time and flipped to 'paid' or
-- 'failed' by the matching verify step. Nothing tracked attempted orders
-- before this table existed, so pending/failed figures only ever reflect
-- activity from this table's creation onward — the mod revenue dashboard
-- still derives its PAID totals from the authoritative access tables
-- below (book_access/book_downloads/video_access/career_planner_topups),
-- since those already cover full history.
-- =====================================================================
create table if not exists payment_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  category text not null check (category in ('book_purchase', 'book_download', 'video_purchase', 'career_credits')),
  reference_id uuid,
  amount numeric(10, 2) not null,
  razorpay_order_id text not null,
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_payment_orders_status on payment_orders(status);

-- =====================================================================
-- BOOKS: mod-assigned category, free text so a brand-new category can be
-- introduced just by typing it on upload — no separate lookup table.
-- =====================================================================
alter table books add column if not exists category text not null default 'Uncategorized';

-- =====================================================================
-- SUGGESTIONS: free-text feedback any user can submit; read by mods and
-- CAP educators (see isModOrCapTutor in the Lambda) in a dedicated list,
-- same shape as consult_requests but with no per-recipient clear tracking.
-- =====================================================================
create table if not exists suggestions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  message text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_suggestions_created_at on suggestions(created_at desc);

-- =====================================================================
-- VIDEOS: same mod-assigned, free-text category as books above.
-- =====================================================================
alter table videos add column if not exists category text not null default 'Uncategorized';

-- =====================================================================
-- SUGGESTION_CLEARS: same per-recipient dismissal pattern as
-- consult_request_clears — every mod/CAP educator sees every suggestion
-- until they personally clear it; clearing only removes it from that one
-- recipient's own list, the row itself is never deleted.
-- =====================================================================
create table if not exists suggestion_clears (
  suggestion_id uuid not null references suggestions(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  cleared_at timestamptz not null default now(),
  primary key (suggestion_id, user_id)
);

-- =====================================================================
-- SHOP: physical merchandise, bolted onto the website (and app, once it
-- adds a Shop tab) alongside the existing all-digital books/videos/
-- services. A mod-created product has real stock (unlike content, which
-- never runs out); addresses are a user's own saved delivery locations,
-- reusable across orders; an order snapshots each item's title/price at
-- purchase time (shop_order_items) so a later catalog edit never changes
-- a past order's total. No Razorpay wiring yet — see placeOrder in the
-- Lambda; orders are recorded immediately as 'placed' (pay-on-delivery
-- style) rather than gated behind a payment, unlike every book/video/
-- service purchase elsewhere in this schema.
-- =====================================================================
create table if not exists products (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  price numeric(10, 2) not null check (price > 0),
  stock integer not null default 0 check (stock >= 0),
  cover_key text not null,
  category text not null default 'Uncategorized',
  is_active boolean not null default true,
  position integer not null default 0,
  created_by uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists idx_products_created_at on products(created_at desc);
create index if not exists idx_products_active_position on products(is_active, position);

create table if not exists addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  full_name text not null,
  phone text not null,
  line1 text not null,
  line2 text,
  city text not null,
  state text not null,
  postal_code text not null,
  country text not null default 'India',
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_addresses_user on addresses(user_id);

create table if not exists shop_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  -- restrict, not cascade: deleting a saved address a past order still
  -- points at would silently orphan that order's shipping info.
  address_id uuid not null references addresses(id) on delete restrict,
  status text not null default 'placed' check (status in ('placed', 'confirmed', 'shipped', 'delivered', 'cancelled')),
  total_amount numeric(10, 2) not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_shop_orders_user on shop_orders(user_id, created_at desc);
create index if not exists idx_shop_orders_status on shop_orders(status);

create table if not exists shop_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references shop_orders(id) on delete cascade,
  product_id uuid not null references products(id) on delete restrict,
  title text not null,
  unit_price numeric(10, 2) not null,
  quantity integer not null check (quantity > 0)
);

create index if not exists idx_shop_order_items_order on shop_order_items(order_id);

-- =====================================================================
-- BOOK CART ORDERS: the website's cart-and-checkout flow for buying
-- several books in one go, replacing the merchandise Shop above (removed
-- from the website, but its tables are left in place rather than dropped
-- — no live data is touched here). Reuses the same `addresses` table (a
-- cart checkout still collects one, same as Shop did) and the same
-- order/order_items shape as shop_orders/shop_order_items, but — unlike
-- the Shop's pay-on-delivery style — gated behind a real Razorpay payment
-- the same way every individual book/video purchase elsewhere in this
-- schema already is. Quantity multiplies the bill the same way it would
-- for a physical good; granting access, below, does not multiply with it
-- — a book is owned or not, regardless of how many "copies" were bought.
-- =====================================================================
create table if not exists book_cart_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  address_id uuid not null references addresses(id) on delete restrict,
  status text not null default 'pending' check (status in ('pending', 'paid')),
  total_amount numeric(10, 2) not null,
  razorpay_order_id text,
  created_at timestamptz not null default now()
);

create index if not exists idx_book_cart_orders_user on book_cart_orders(user_id, created_at desc);

create table if not exists book_cart_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references book_cart_orders(id) on delete cascade,
  book_id uuid not null references books(id) on delete restrict,
  title text not null,
  unit_price numeric(10, 2) not null,
  quantity integer not null check (quantity > 0)
);

create index if not exists idx_book_cart_order_items_order on book_cart_order_items(order_id);

-- A book can be ordered for physical delivery independently of whether
-- it's free (or priced) to read — null means a mod hasn't offered delivery
-- for this book at all, same null-means-not-offered convention as
-- download_price above.
alter table books add column if not exists delivery_cost numeric(10, 2);

-- Records the discount (if any) a book-cart order actually applied, so a
-- past order/receipt can still show it even after the code itself is
-- edited or deactivated later.
alter table book_cart_orders add column if not exists discount_amount numeric(10, 2) not null default 0;
alter table book_cart_orders add column if not exists redeem_code text;
alter table book_cart_orders add column if not exists redeem_code_id uuid;

-- =====================================================================
-- REDEEM CODES: a mod-created flat-₹-off code, optionally entered at
-- book-cart checkout. One redemption per user per code (not just a global
-- use-once) — redeem_code_redemptions' primary key enforces that — and
-- max_uses (null = unlimited) caps how many different users can redeem it
-- at all. use_count is a denormalized counter checked (and incremented)
-- atomically against max_uses so two near-simultaneous checkouts can't
-- both slip in under the cap.
-- =====================================================================
create table if not exists redeem_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  discount_amount numeric(10, 2) not null check (discount_amount > 0),
  max_uses integer,
  use_count integer not null default 0,
  is_active boolean not null default true,
  created_by uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists redeem_code_redemptions (
  redeem_code_id uuid not null references redeem_codes(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  book_cart_order_id uuid references book_cart_orders(id) on delete set null,
  redeemed_at timestamptz not null default now(),
  primary key (redeem_code_id, user_id)
);

-- =====================================================================
-- BOOK BUNDLES: a mod-assembled set of existing books sold together for
-- one discounted price, shown in its own shelf above the grid on the
-- e-books page. A bundle owns no files of its own — it is purely a
-- grouping over `books`, so the covers, PDFs and descriptions it shows
-- are the books' own.
--
-- Buying a bundle does not create a new kind of entitlement: the verify
-- handler fans the purchase out into ordinary book_access rows (and
-- book_downloads rows, if the download price was paid) for every book in
-- it. That means every existing read/download path keeps working
-- untouched, and the books stay owned even if the bundle is later
-- deleted. book_bundle_access exists only so the shelf can show the
-- bundle itself as owned.
-- =====================================================================
create table if not exists book_bundles (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  -- Bundles are always filed under one fixed category (the mod does not
  -- pick it), so the e-books category rail gets a "Bundles" chip for free.
  category text not null default 'Bundles',
  price numeric(10, 2) not null check (price > 0),
  -- The "was" figure struck through next to the sale price. Optional —
  -- null just means no strike-through is shown.
  original_price numeric(10, 2),
  -- Independent of `price`, exactly as books.download_price is of
  -- books.price: null means the bundle is not offered for download.
  download_price numeric(10, 2) check (download_price is null or download_price > 0),
  created_by uuid not null references users(id) on delete cascade,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  -- A struck-through price that is not above the price being charged
  -- would advertise a discount that does not exist.
  constraint book_bundles_original_price_check
    check (original_price is null or original_price > price)
);

-- Membership. `is_cover` marks the (at most three) books whose covers are
-- fanned out as the bundle's artwork; if a mod marks none, the client
-- falls back to the first three by position.
create table if not exists book_bundle_items (
  bundle_id uuid not null references book_bundles(id) on delete cascade,
  book_id uuid not null references books(id) on delete cascade,
  is_cover boolean not null default false,
  position integer not null default 0,
  primary key (bundle_id, book_id)
);

create index if not exists idx_book_bundle_items_bundle on book_bundle_items(bundle_id);

-- One row per (bundle, user) who has bought it. Only ever inserted after
-- a verified Razorpay payment — see verifyBundlePurchase in the Lambda —
-- the same guarantee book_access gives.
create table if not exists book_bundle_access (
  bundle_id uuid not null references book_bundles(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (bundle_id, user_id)
);

-- Mirrors book_downloads: paying the bundle's download price grants the
-- PDF download for every book in it.
create table if not exists book_bundle_downloads (
  bundle_id uuid not null references book_bundles(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (bundle_id, user_id)
);

create index if not exists idx_book_bundles_position on book_bundles(position, created_at desc);

-- payment_orders.category is a closed set, so the two new bundle order
-- kinds have to be added to it before recordPaymentOrder can write them.
do $$
begin
  alter table payment_orders drop constraint if exists payment_orders_category_check;
  alter table payment_orders add constraint payment_orders_category_check
    check (category in ('book_purchase', 'book_download', 'video_purchase',
                        'career_credits', 'bundle_purchase', 'bundle_download'));
end $$;

-- ---------------------------------------------------------------------
-- DONATIONS: an open-ended gift to the foundation, not a purchase of
-- anything. The amount is whatever the donor types, so unlike every
-- other paid thing here there is no price to look up server-side — the
-- requested amount is carried on the order row and re-read from
-- Razorpay's own record at verify time, so the client can't claim to
-- have given more than it paid.
--
-- name/phone are captured per donation rather than read off the profile:
-- someone may want a gift recorded under a family name, or give a
-- contact number that isn't the one they signed up with. The donor must
-- still be signed in, so user_id is always known and is what the public
-- donor list is keyed on.
create table if not exists donations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  donor_name text not null,
  phone text not null,
  amount numeric(10, 2) not null check (amount > 0),
  razorpay_order_id text not null unique,
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed')),
  created_at timestamptz not null default now()
);

create index if not exists idx_donations_paid on donations(status, created_at desc);

-- payment_orders.category is a closed set, so 'donation' has to join it
-- before recordPaymentOrder can write a donation order.
do $$
begin
  alter table payment_orders drop constraint if exists payment_orders_category_check;
  alter table payment_orders add constraint payment_orders_category_check
    check (category in ('book_purchase', 'book_download', 'video_purchase',
                        'career_credits', 'bundle_purchase', 'bundle_download',
                        'donation'));
end $$;

-- Mod-controlled presentation of the donations page. Exactly one row —
-- the boolean primary key with a check makes a second one impossible —
-- so reads never have to pick between candidates.
--
-- total_override exists because the figure on the page is a campaign
-- total, not an audit of this table: gifts arrive by bank transfer and
-- in person too, and a mod needs to be able to state the real number.
-- Null means "show what the donations table actually adds up to".
--
-- donors_public is off by default: the donor list stays visible to mods
-- only until someone deliberately publishes it.
create table if not exists donation_settings (
  id boolean primary key default true check (id),
  total_override numeric(12, 2) check (total_override is null or total_override >= 0),
  donors_public boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references users(id) on delete set null
);

insert into donation_settings (id) values (true) on conflict (id) do nothing;

-- =====================================================================
-- GOOGLE PLAY BILLING
--
-- Google requires its own billing system for digital content bought
-- inside the Android app, so the app's four digital purchases (reading a
-- book, downloading one, a video, Career Planner credits) go through Play
-- rather than Razorpay. Razorpay stays for the web app and for the flows
-- Play's payments policy exempts — and, in the case of physical goods,
-- actively forbids from using Play Billing: delivering a physical book
-- (book_cart_orders), the shop, donations and consultations.
--
-- Applied to a live database by aws/migrations/2026-12-03-play-billing.sql.
-- =====================================================================

-- payment_orders predates Play and assumed Razorpay was the only payer.
-- A Play purchase has no identifier until the user completes checkout
-- (Play mints the token itself), so razorpay_order_id stops being
-- mandatory and `provider` tells the two kinds of row apart.
alter table payment_orders alter column razorpay_order_id drop not null;
alter table payment_orders add column if not exists provider text not null default 'razorpay';
alter table payment_orders add column if not exists play_purchase_token text;

do $$
begin
  alter table payment_orders drop constraint if exists payment_orders_provider_check;
  alter table payment_orders add constraint payment_orders_provider_check
    check (provider in ('razorpay', 'play'));

  alter table payment_orders drop constraint if exists payment_orders_reference_check;
  alter table payment_orders add constraint payment_orders_reference_check
    check (
      (provider = 'razorpay' and razorpay_order_id is not null)
      or provider = 'play'
    );
end $$;

create index if not exists idx_payment_orders_play_token
  on payment_orders(play_purchase_token) where play_purchase_token is not null;

-- One row per Play purchaseToken that was verified and granted — the
-- replay guard. Play keeps handing the same token to the client until
-- it's consumed and a client can post it back as often as it likes, so
-- this primary key is what stops one payment unlocking more than the one
-- thing it paid for (harmless for a permanent unlock, but it would
-- otherwise credit a Career Planner top-up over and over).
--
-- `acknowledged` tracks Play's mandatory acknowledgement: anything still
-- unacknowledged after three days is auto-refunded and revoked by Google,
-- so a failure to acknowledge needs to be visible and retryable.
create table if not exists play_purchases (
  purchase_token text primary key,
  user_id uuid not null references users(id) on delete cascade,
  product_id text not null,
  category text not null check (category in ('book_purchase', 'book_download', 'video_purchase', 'career_credits')),
  -- Null for career_credits, which buys a credit pack rather than a row
  -- in books/videos — mirrors payment_orders.reference_id.
  reference_id uuid,
  amount numeric(10, 2) not null,
  -- Play's own order identifier, kept for reconciling against the Play
  -- Console revenue reports and for issuing refunds.
  play_order_id text,
  acknowledged boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_play_purchases_user on play_purchases(user_id, created_at desc);
create index if not exists idx_play_purchases_unacked on play_purchases(acknowledged) where not acknowledged;

-- The mapping between a priced book/video/credit pack and the Play
-- Console one-time product that sells it. Mods type arbitrary rupee
-- prices, which Play can't sell directly, so each price is published to
-- Play through the Developer API; this records what Play was last told,
-- so an unchanged price costs no API call (Play caps modifications at
-- 7,200/hour across the whole app).
--
-- `purchase_option_id` names a price within the product. A changed list
-- price or a gifted discount adds another option rather than rewriting
-- the existing one, so a user already quoted the old price can still pay
-- it, and verify can tell which price was actually charged.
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

-- =====================================================================
-- CONTENT_REPORTS: the in-app "report this" channel.
--
-- Required, not optional. Google Play's generative-AI policy obliges any
-- app that shows AI-generated content to give users an in-app way to
-- report or flag offensive output, in context — the Career Planner sends
-- user input to Gemini and renders whatever comes back, so it is squarely
-- covered. The same control doubles as the user-reporting mechanism Play
-- expects wherever one user can see another's uploaded avatar and name
-- (the Users directory).
--
-- Shaped after `suggestions` deliberately: a report row plus a
-- per-recipient clears table, so every mod sees every report until they
-- personally dismiss it and the row itself is never destroyed.
--
-- Every statement is idempotent; re-running the file is harmless.
-- =====================================================================
create table if not exists content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references users(id) on delete cascade,
  -- Which surface the report came from. Checked in the Lambda too, but
  -- constrained here so a bad write can never land.
  subject_type text not null check (subject_type in ('career_plan', 'user')),
  -- Identifies the thing reported *within* that surface: a
  -- career_planner_generations id, or a profiles id. Deliberately not a
  -- foreign key — the target lives in a different table per subject_type,
  -- and a report must outlive the thing it is about (a user who deletes
  -- their generated plan, or their account, must not erase the report).
  subject_id uuid,
  reason text not null check (reason in ('offensive', 'harmful', 'inaccurate', 'spam', 'other')),
  details text,
  -- Snapshot of what the reporter was actually looking at. Without this a
  -- report about AI output would be unreviewable the moment the
  -- generation is deleted, which is exactly when it matters most.
  subject_excerpt text,
  created_at timestamptz not null default now()
);

create index if not exists idx_content_reports_created_at on content_reports(created_at desc);

create table if not exists content_report_clears (
  report_id uuid not null references content_reports(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  cleared_at timestamptz not null default now(),
  primary key (report_id, user_id)
);

