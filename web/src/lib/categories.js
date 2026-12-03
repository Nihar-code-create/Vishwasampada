// Books and videos both carry a free-text `category` with no lookup table
// behind it (see listBookCategories/listVideoCategories in the Lambda), so
// the pickable list is whatever the loaded items happen to use.

// Matches the label the app's own BooksPage/VideosPage fall back to, so a
// book with no category reads the same on web and in the app.
export const UNCATEGORIZED = 'Uncategorized';

export function categoryOf(item) {
  return item?.category?.trim() || UNCATEGORIZED;
}

// Alphabetical, but with the catch-all bucket pinned last so it never
// sits between two real categories.
export function buildCategories(items) {
  const counts = new Map();
  for (const item of items ?? []) {
    const name = categoryOf(item);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort(([a], [b]) => {
      if (a === UNCATEGORIZED) return 1;
      if (b === UNCATEGORIZED) return -1;
      return a.localeCompare(b);
    })
    .map(([name, count]) => ({ key: name, name, count }));
}
