// Where each book was left open, so re-opening one picks up where it was
// put down instead of starting at the cover again.
//
// Stored as a *page number*, never the reader's internal leaf index: a
// leaf holds two pages on a desktop spread and one on a phone, so a leaf
// index saved on a laptop would land on the wrong page when the same
// book is opened on a phone. The page number means the same thing in
// both. See BookReaderModal for the conversion each way.
const KEY = 'vs_reading_progress';
// Enough to cover any plausible library; the oldest entries fall off so
// localStorage can't grow without bound.
const MAX_ENTRIES = 200;

function readAll() {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    // Private mode, a quota error, or something else wrote nonsense
    // here. Losing a bookmark is not worth breaking the reader over.
    return {};
  }
}

export function loadReadingPage(bookId) {
  if (!bookId) return 0;
  const entry = readAll()[bookId];
  return typeof entry?.page === 'number' && entry.page > 0 ? entry.page : 0;
}

export function saveReadingPage(bookId, page) {
  if (!bookId) return;
  try {
    const all = readAll();
    if (!page || page <= 0) delete all[bookId];
    else all[bookId] = { page, at: Date.now() };

    const ids = Object.keys(all);
    if (ids.length > MAX_ENTRIES) {
      ids
        .sort((a, b) => (all[a].at ?? 0) - (all[b].at ?? 0))
        .slice(0, ids.length - MAX_ENTRIES)
        .forEach((id) => delete all[id]);
    }
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // Same reasoning as above — a bookmark that can't be saved is not an
    // error worth surfacing.
  }
}
