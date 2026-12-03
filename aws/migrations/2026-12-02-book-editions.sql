-- Multi-language books: one book, one price, one set of access rows, but a
-- separate PDF and cover per language. Carved out of aws/schema.sql (which
-- stays the full picture) so it can be applied to a live database on its
-- own. Every statement is idempotent, so re-running it is harmless.
--
-- ---- why the columns on `books` are left exactly as they are ------------
--
-- books.language, books.s3_key and books.cover_key stay, and keep meaning
-- "the primary edition". They are not dropped and not renamed. The mobile
-- app is published and older installs keep calling the same endpoints; the
-- moment those columns change shape, every one of them breaks. So the new
-- table is purely additive: an old client reads the primary edition out of
-- `books` exactly as before and never learns the others exist.
--
-- That does mean the primary edition is stored twice — once denormalised on
-- `books`, once as a row here. The alternative (moving it out and leaving a
-- view behind) buys tidiness at the cost of breaking live installs, which
-- is not a trade worth making. uploadBook writes both; they are only ever
-- written together.

create table if not exists book_editions (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references books(id) on delete cascade,
  -- The same free-text label books.language uses (BOOK_LANGUAGES in
  -- constants/languages.js — 'English', 'తెలుగు', …), not a code, so the
  -- two columns stay directly comparable.
  language text not null,
  s3_key text not null,
  cover_key text not null,
  created_at timestamptz not null default now(),
  -- One edition per language per book: offering the same book twice in
  -- Telugu is always a mistake, and the switcher has no way to show it.
  unique (book_id, language)
);

create index if not exists idx_book_editions_book on book_editions(book_id);

-- Backfill: every book that already exists becomes its own first edition,
-- so a book uploaded before this migration behaves identically to a
-- single-language book uploaded after it, with no special-casing anywhere
-- in the API. ON CONFLICT makes re-running this a no-op.
insert into book_editions (book_id, language, s3_key, cover_key)
select id, language, s3_key, cover_key
from books
on conflict (book_id, language) do nothing;
