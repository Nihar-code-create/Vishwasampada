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

-- Square (1:1) cover image, shown in the book grid alongside the title.
-- Added not-null after the table already existed — safe only because the
-- table was emptied of pre-cover-support rows before this ran.
alter table books add column if not exists cover_key text;
alter table books alter column cover_key set not null;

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

create table if not exists alarm_sounds (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  s3_key text not null,
  uploaded_by uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now()
);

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

create index if not exists idx_alarm_sounds_created_at on alarm_sounds(created_at desc);

-- =====================================================================
-- STRICT MODE / SCREEN TIME: feature removed entirely. It depended on a
-- custom AccessibilityService that Google Play Protect flags as a
-- "Deceptive Accessibility Tool" signature (an AccessibilityService
-- combined with foreground-app detection + a block/redirect action) —
-- see plugins/withStrictModeAccessibility.js's removal. Nothing in the
-- app references this table/these columns anymore.
-- =====================================================================
drop table if exists strict_mode_apps;
alter table profiles drop column if exists strict_mode_pin;
alter table profiles drop column if exists strict_mode_enabled;
