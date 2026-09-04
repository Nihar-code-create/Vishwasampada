-- =====================================================================
-- Vishwasampada — full database setup
-- =====================================================================
-- Single consolidated script combining every migration under
-- supabase/migrations/, in the order they were applied. Every statement
-- below is idempotent (IF NOT EXISTS / DROP ... IF EXISTS / CREATE OR
-- REPLACE), so this file is safe to run top-to-bottom on a fresh project
-- or re-run on one that already has some/all of it applied.
-- =====================================================================


-- =====================================================================
-- 1. PROFILES: primary key
-- (from 20260823_add_profiles_primary_key.sql)
-- =====================================================================
-- profiles.id is already unique (it's each user's auth.users id, set on
-- signup in AuthContext.js), but it was never declared as the table's
-- primary key. Without one, Supabase's Table Editor can't target a single
-- row to update/delete, which is why editing any cell (including role)
-- fails with "Add a primary key column to your table first".
--
-- Guarded with a existence check (Postgres has no "add primary key if not
-- exists") so this stays safe to run again on a project where it already
-- applied.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.profiles'::regclass and contype = 'p'
  ) then
    alter table public.profiles add primary key (id);
  end if;
end $$;


-- =====================================================================
-- 2. PROFILES: win-streak tracking
-- (from 20260823_add_streak_to_profiles.sql)
-- =====================================================================
-- current_streak: number of consecutive days the user has won at least one game.
-- last_streak_date: the local calendar date (device-local, YYYY-MM-DD) of the
-- most recent day a win was recorded, used to decide whether a new win
-- extends, restarts, or is a no-op for the streak.
alter table public.profiles
  add column if not exists current_streak integer not null default 0,
  add column if not exists last_streak_date date;


-- =====================================================================
-- 3. PROFILES: default role
-- (from 20260823_default_profiles_role.sql)
-- =====================================================================
-- Every profile defaults to the "user" role unless changed later. This is a
-- plain, freely-editable column — the default only fills it in when a row
-- is inserted without an explicit role (e.g. from the Supabase dashboard or
-- any future signup path), it does not restrict updates afterward.
alter table public.profiles
  alter column role set default 'user';

-- Backfill any existing rows that were created before the role column existed.
update public.profiles
set role = 'user'
where role is null;


-- =====================================================================
-- 4. PROFILES: allow users to update their own row
-- (from 20260823_profiles_update_policy.sql)
-- =====================================================================
-- If profiles has row level security enabled (common Supabase default) but
-- never had an UPDATE policy, any write a signed-in user makes to their own
-- row — e.g. recordWin() bumping current_streak/last_streak_date after a
-- game win — silently fails, even though reads still work fine. This lets
-- a user update only their own row, and nothing else about theirs or
-- anyone else's.
drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update
  using (id = auth.uid())
  with check (id = auth.uid());


-- =====================================================================
-- 5. NOTIFICATIONS: tables, RLS, and profile read policies
-- (from 20260823_add_notifications.sql)
-- =====================================================================
-- Admin-authored notifications, either broadcast (recipient_id is null,
-- meaning "everyone") or aimed at one specific user.
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid references auth.users(id) on delete cascade,
  message text not null,
  created_at timestamptz not null default now()
);

-- Per-user read tracking. Needed separately from `notifications` because a
-- single broadcast row (recipient_id is null) is read independently by many
-- different users, not just one.
create table if not exists public.notification_reads (
  notification_id uuid not null references public.notifications(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (notification_id, user_id)
);

alter table public.notifications enable row level security;
alter table public.notification_reads enable row level security;

-- A user can see a notification if it was broadcast to everyone, sent
-- directly to them, or sent by them (so admins can see their own sends).
drop policy if exists "Users can view their notifications" on public.notifications;
create policy "Users can view their notifications"
  on public.notifications for select
  using (
    recipient_id is null
    or recipient_id = auth.uid()
    or sender_id = auth.uid()
  );

-- Only admins may create notifications, and only as themselves.
-- (superseded by the case-insensitive version in section 6, kept here for history)
drop policy if exists "Admins can send notifications" on public.notifications;
create policy "Admins can send notifications"
  on public.notifications for insert
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.profiles
      where profiles.id = auth.uid() and profiles.role = 'admin'
    )
  );

-- Everyone manages only their own read marks.
drop policy if exists "Users can view their own read marks" on public.notification_reads;
create policy "Users can view their own read marks"
  on public.notification_reads for select
  using (user_id = auth.uid());

drop policy if exists "Users can mark their notifications read" on public.notification_reads;
create policy "Users can mark their notifications read"
  on public.notification_reads for insert
  with check (user_id = auth.uid());

-- Every signed-in user can read their own profile row (needed so the app can
-- check its own role), and admins can additionally read every profile (id +
-- full_name) so they can search/pick a recipient when creating a notification.
drop policy if exists "Users can view their own profile" on public.profiles;
create policy "Users can view their own profile"
  on public.profiles for select
  using (id = auth.uid());

-- (superseded by the case-insensitive version in section 6, kept here for history)
drop policy if exists "Admins can view all profiles" on public.profiles;
create policy "Admins can view all profiles"
  on public.profiles for select
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin'
    )
  );


-- =====================================================================
-- 6. ADMIN CHECKS: case-insensitive role matching
-- (from 20260824_case_insensitive_admin_check.sql)
-- =====================================================================
-- The app's admin check is now case-insensitive (a role typed as "Admin"
-- still counts), so the database-side checks that gate who may send
-- notifications and who may read every profile need to match, or a user
-- could see the "Create Notification" button yet have the actual insert
-- rejected by RLS.
drop policy if exists "Admins can send notifications" on public.notifications;
create policy "Admins can send notifications"
  on public.notifications for insert
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.profiles
      where profiles.id = auth.uid() and lower(profiles.role) = 'admin'
    )
  );

drop policy if exists "Admins can view all profiles" on public.profiles;
create policy "Admins can view all profiles"
  on public.profiles for select
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and lower(p.role) = 'admin'
    )
  );


-- =====================================================================
-- 7. ADMIN CHECKS: fix infinite recursion via SECURITY DEFINER function
-- (from 20260824_fix_admin_policy_recursion.sql)
-- =====================================================================
-- "Admins can view all profiles" queries public.profiles from inside a
-- policy defined ON public.profiles, so Postgres has to re-evaluate that
-- same policy to answer its own subquery — infinite recursion (42P17).
--
-- The fix: move the role check into a SECURITY DEFINER function. Such a
-- function runs with the privileges of its owner, so its internal query
-- bypasses RLS entirely instead of re-triggering the policy that called it.
create or replace function public.is_admin(uid uuid)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = uid and lower(role) = 'admin'
  );
$$;

grant execute on function public.is_admin(uuid) to authenticated;

drop policy if exists "Admins can view all profiles" on public.profiles;
create policy "Admins can view all profiles"
  on public.profiles for select
  using (public.is_admin(auth.uid()));

drop policy if exists "Admins can send notifications" on public.notifications;
create policy "Admins can send notifications"
  on public.notifications for insert
  with check (
    sender_id = auth.uid()
    and public.is_admin(auth.uid())
  );


-- =====================================================================
-- 8. PROFILES: profile picture selection
-- (from 20260825_add_pfp_number_to_profiles.sql)
-- =====================================================================
-- Adds a profile picture selection to profiles. pfp_number just references
-- one of the 30 bundled images in assets/pfp (see constants/avatars.js) —
-- there is no external image storage, the app ships the images itself.
alter table public.profiles
  add column if not exists pfp_number integer;


-- =====================================================================
-- 9. NOTIFICATIONS: enable realtime
-- (from 20260826_enable_notifications_realtime.sql)
-- =====================================================================
-- Notifications should reach recipients live when an admin sends one,
-- instead of the client polling on a timer — the client now subscribes to
-- inserts on this table, which requires it to be part of the realtime
-- publication.
alter publication supabase_realtime add table public.notifications;


-- =====================================================================
-- 10. NOTIFICATIONS: admin edit/delete
-- (from 20260826_notifications_admin_edit_delete.sql)
-- =====================================================================
-- Admins get edit/delete on any single notification plus a "clear all" tool
-- in the Notifications page — the notifications table only had insert/select
-- policies until now, so both actions would otherwise be silently rejected
-- by RLS regardless of what the client-side UI allows.
drop policy if exists "Admins can update notifications" on public.notifications;
create policy "Admins can update notifications"
  on public.notifications for update
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

drop policy if exists "Admins can delete notifications" on public.notifications;
create policy "Admins can delete notifications"
  on public.notifications for delete
  using (public.is_admin(auth.uid()));


-- =====================================================================
-- 11. PROFILES: Strict Mode PIN + on/off flag
-- =====================================================================
-- strict_mode_pin: a 6-digit PIN the user sets the first time they enable
-- Strict Mode. It gates both re-entering the Strict Mode dialog once
-- enabled and turning enforcement back off, so a device's other users
-- can't just switch it off. Never selected into the app-wide profile
-- fetch in AuthContext — only read/compared inside the dedicated
-- verify/set functions in lib/strictMode.js, so it isn't held in memory
-- any more broadly than it needs to be.
--
-- strict_mode_enabled: whether enforcement is currently active. Safe to
-- expose broadly (it's not a secret), so it is part of the normal
-- profile fetch.
alter table public.profiles
  add column if not exists strict_mode_pin text,
  add column if not exists strict_mode_enabled boolean not null default false;


-- =====================================================================
-- 12. STRICT MODE: per-app daily limits
-- =====================================================================
-- One row per (user, app) the user has added to Strict Mode, with the
-- daily time limit (in minutes) they chose for it. Actually blocking the
-- app on-device past that limit happens natively on Android (Usage
-- Stats + an Accessibility Service / overlay) — this table is just the
-- synced source of truth for which apps + limits are configured.
create table if not exists public.strict_mode_apps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  package_name text not null,
  app_label text not null,
  daily_limit_minutes integer not null,
  created_at timestamptz not null default now(),
  unique (user_id, package_name)
);

alter table public.strict_mode_apps enable row level security;

drop policy if exists "Users can view their own strict mode apps" on public.strict_mode_apps;
create policy "Users can view their own strict mode apps"
  on public.strict_mode_apps for select
  using (user_id = auth.uid());

drop policy if exists "Users can add their own strict mode apps" on public.strict_mode_apps;
create policy "Users can add their own strict mode apps"
  on public.strict_mode_apps for insert
  with check (user_id = auth.uid());

drop policy if exists "Users can update their own strict mode apps" on public.strict_mode_apps;
create policy "Users can update their own strict mode apps"
  on public.strict_mode_apps for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "Users can delete their own strict mode apps" on public.strict_mode_apps;
create policy "Users can delete their own strict mode apps"
  on public.strict_mode_apps for delete
  using (user_id = auth.uid());
