-- A per-language description for a book edition. A translation usually
-- wants its blurb in its own language too, so the Telugu edition of a book
-- can describe itself in Telugu rather than reusing the English text.
--
-- Nullable on purpose: an edition without one falls back to the book's own
-- description (books.description), which is what every edition backfilled
-- by 2026-12-02-book-editions.sql does. Idempotent, so re-running is safe.

alter table book_editions add column if not exists description text;

-- The primary edition is the book itself, so it starts out describing
-- itself exactly as the book does. Only fills rows that have nothing yet,
-- so re-running cannot overwrite a description someone has since written.
update book_editions e
   set description = b.description
  from books b
 where b.id = e.book_id
   and e.description is null
   and e.language = b.language;
