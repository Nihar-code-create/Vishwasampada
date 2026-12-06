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
