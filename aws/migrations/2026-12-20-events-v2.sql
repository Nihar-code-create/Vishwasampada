-- EVENTS v2: five event types instead of one. 'custom' is the original
-- mod-built dynamic form (events.fields), kept byte-for-byte as-is and
-- selected by the new events.type column's default. The four new types
-- each reuse one new events.config jsonb column with a different shape:
--   quiz            -> {"questions":[
--                        {"id","text","timeLimitSeconds","kind":"choice",
--                         "options":[{"id","text"}],"correctOptionId"} |
--                        {"id","text","timeLimitSeconds","kind":"blank",
--                         "correctText"} ]}
--   survey          -> {"questions":[
--                        {"id","text","kind":"single"|"multi",
--                         "options":[{"id","text"}]} |
--                        {"id","text","kind":"blank"} ]}
--   competition     -> {"competitionType":"essay"|"photography"|"drawing"}
--   project_display -> {} (fixed schema, not mod-authored)
--   custom          -> {} (unused — keeps using events.fields as before)
-- event_submissions.score/max_score are populated only for 'quiz'
-- submissions (server-graded on submit, never shown to the submitter).
-- Every statement is idempotent.

alter table events add column if not exists type text not null default 'custom';
alter table events add column if not exists config jsonb not null default '{}'::jsonb;

do $$
begin
  alter table events drop constraint if exists events_type_check;
  alter table events add constraint events_type_check
    check (type in ('custom', 'quiz', 'survey', 'competition', 'project_display'));
end $$;

comment on column events.type is
  'Which end-user flow this event uses — see this migration''s header comment for events.config''s shape per type.';
comment on column events.config is
  'Type-specific config, shape depends on events.type. Empty object for custom/project_display.';

alter table event_submissions add column if not exists score integer;
alter table event_submissions add column if not exists max_score integer;

comment on column event_submissions.score is 'Auto-graded quiz score. Null for every non-quiz submission.';
comment on column event_submissions.max_score is 'Total gradable quiz questions at submit time. Null for every non-quiz submission.';
