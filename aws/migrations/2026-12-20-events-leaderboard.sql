-- Quiz leaderboard: a mod-controlled reveal. Scores are always computed
-- at submit time (event_submissions.score/max_score, see
-- aws/migrations/2026-12-20-events-v2.sql), but participants only see a
-- ranked leaderboard once the mod explicitly publishes it — kept as its
-- own boolean rather than inferred from anything else, so a mod can
-- publish, then unpublish, independent of the quiz's deadline/closed
-- state. Meaningless for every non-quiz type, same as events.config is
-- for 'custom'/'project_display'.
alter table events add column if not exists leaderboard_published boolean not null default false;

comment on column events.leaderboard_published is
  'Quiz-only: whether participants (not just mods) can fetch GET /events/:id/leaderboard. Toggled via PATCH /events/:id/leaderboard.';
