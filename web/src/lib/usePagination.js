import { useMemo, useState, useEffect } from 'react';

export function usePagination(items, pageSize = 12) {
  const [page, setPage] = useState(1);
  const list = items ?? [];
  const pageCount = Math.max(1, Math.ceil(list.length / pageSize));

  // Snap back to a valid page if the underlying list shrinks (a filter
  // changes, or the last item on the last page gets removed).
  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [pageCount, page]);

  const pageItems = useMemo(
    () => list.slice((page - 1) * pageSize, page * pageSize),
    [list, page, pageSize]
  );

  return { page, setPage, pageCount, pageItems };
}
