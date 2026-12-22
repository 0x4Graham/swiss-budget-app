import { useState, useMemo } from 'react';

export type SortDirection = 'asc' | 'desc';

interface UseSortableResult<T> {
  sorted: T[];
  sortKey: string | null;
  sortDir: SortDirection;
  toggleSort: (key: string) => void;
}

/**
 * Client-side sorting hook for small datasets.
 * Clicking the same column toggles asc↔desc; clicking a different column starts with asc.
 */
export function useSortable<T>(
  data: T[],
  defaultKey: string | null = null,
  defaultDir: SortDirection = 'asc',
): UseSortableResult<T> {
  const [sortKey, setSortKey] = useState<string | null>(defaultKey);
  const [sortDir, setSortDir] = useState<SortDirection>(defaultDir);

  function toggleSort(key: string) {
    if (key === sortKey) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  }

  const sorted = useMemo(() => {
    if (!sortKey) return data;

    return [...data].sort((a, b) => {
      const aVal = (a as Record<string, unknown>)[sortKey];
      const bVal = (b as Record<string, unknown>)[sortKey];

      // Nulls always go last
      if (aVal == null && bVal == null) return 0;
      if (aVal == null) return 1;
      if (bVal == null) return -1;

      let cmp: number;
      if (typeof aVal === 'number' && typeof bVal === 'number') {
        cmp = aVal - bVal;
      } else {
        cmp = String(aVal).localeCompare(String(bVal), 'de-CH', { sensitivity: 'base' });
      }

      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [data, sortKey, sortDir]);

  return { sorted, sortKey, sortDir, toggleSort };
}
