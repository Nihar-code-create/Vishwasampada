-- EVENTS: a mod-created, time-boxed call to action with a mod-defined
-- dynamic form. Cover photo storage reuses BOOKS_BUCKET under an
-- event-covers/ prefix, the same bucket services' cover photos live in
-- under service-covers/ — see presignEventUpload in aws/lambda/index.mjs.
-- Every statement here is idempotent, so re-running it is harmless.

create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  cover_key text not null,
  deadline date not null,
  button_label text not null default 'Participate',
  -- Ordered array of form-field definitions a mod builds while creating
  -- the event, e.g. [{"id":"f1a2b3","label":"Full name","type":"text"},
  -- {"id":"f9c8d7","label":"Age","type":"number"}]. type is one of
  -- 'text' | 'number' | 'email' | 'paragraph'. A JSONB array, not a child
  -- table: the list is small, mod-authored once, strictly order-sensitive,
  -- and never queried/filtered on an individual field's label or type —
  -- only ever read whole, either to validate a submission or to label one
  -- for a mod. A relational event_fields table would just need its own
  -- position column to do what array order already gives for free.
  fields jsonb not null default '[]'::jsonb,
  created_by uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists idx_events_created_at on events(created_at desc);

-- One row per (event, user) submission. The unique constraint is what
-- actually enforces "one submission per user per event" — not just
-- app-level logic — so a double-tap or a retried request can never create
-- two rows for the same user. answers is a plain object keyed by each
-- field's id (not a parallel array matched by position), so a submission
-- stays self-describing and safe to label even if the event's `fields`
-- array is edited later, e.g. {"f1a2b3": "Jane Doe", "f9c8d7": "24"}.
create table if not exists event_submissions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  answers jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (event_id, user_id)
);

create index if not exists idx_event_submissions_event on event_submissions(event_id);
