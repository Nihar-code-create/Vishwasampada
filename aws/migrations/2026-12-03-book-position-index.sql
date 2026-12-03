-- listBooks now orders by books.position (mod drag-to-reorder) instead of
-- created_at, so the column wants an index the way gallery_photos.position
-- already has one.
--
-- The column itself, its backfill and its NOT NULL/default all predate this
-- and live in schema.sql — only the index is new here. Idempotent, so
-- re-running is safe.

create index if not exists idx_books_position on books(position);
