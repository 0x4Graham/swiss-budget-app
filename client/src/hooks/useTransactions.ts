import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { autoCategorize, getTransactions, reEnrichTransactions, toggleWorkRelated, updateCategory } from '../api/transactions';
import type { TransactionFilters } from '../types/transaction';

/**
 * Parse URL search params into TransactionFilters.
 * URL is the single source of truth for filter state.
 */
function filtersFromParams(params: URLSearchParams): TransactionFilters {
  const f: TransactionFilters = {
    page: 1,
    pageSize: 50,
  };

  const dateFrom = params.get('dateFrom');
  const dateTo = params.get('dateTo');
  const source = params.get('source');
  const currency = params.get('currency');
  const category = params.get('category');
  const transactionType = params.get('transactionType');
  const search = params.get('search');
  const page = params.get('page');
  const pageSize = params.get('pageSize');
  const sortBy = params.get('sortBy');
  const sortDir = params.get('sortDir');
  const amountMin = params.get('amountMin');
  const amountMax = params.get('amountMax');

  if (dateFrom) f.dateFrom = dateFrom;
  if (dateTo) f.dateTo = dateTo;
  if (source) f.source = source;
  if (currency) f.currency = currency;
  if (category) f.category = category;
  if (transactionType) f.transactionType = transactionType;
  if (search) f.search = search;
  if (page) f.page = Number(page);
  if (pageSize) f.pageSize = Number(pageSize);
  if (sortBy) f.sortBy = sortBy as TransactionFilters['sortBy'];
  if (sortDir) f.sortDir = sortDir as TransactionFilters['sortDir'];
  if (amountMin) f.amountMin = Number(amountMin);
  if (amountMax) f.amountMax = Number(amountMax);

  return f;
}

function filtersToParams(filters: TransactionFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.dateFrom) params.set('dateFrom', filters.dateFrom);
  if (filters.dateTo) params.set('dateTo', filters.dateTo);
  if (filters.source) params.set('source', filters.source);
  if (filters.currency) params.set('currency', filters.currency);
  if (filters.category) params.set('category', filters.category);
  if (filters.transactionType) params.set('transactionType', filters.transactionType);
  if (filters.search) params.set('search', filters.search);
  if (filters.page && filters.page > 1) params.set('page', String(filters.page));
  if (filters.pageSize && filters.pageSize !== 50) params.set('pageSize', String(filters.pageSize));
  if (filters.sortBy) params.set('sortBy', filters.sortBy);
  if (filters.sortDir) params.set('sortDir', filters.sortDir);
  if (filters.amountMin != null) params.set('amountMin', String(filters.amountMin));
  if (filters.amountMax != null) params.set('amountMax', String(filters.amountMax));
  return params;
}

export function useTransactions() {
  const [searchParams, setSearchParams] = useSearchParams();

  // Derive filters from URL — URL is the source of truth
  const filters = useMemo(() => filtersFromParams(searchParams), [searchParams]);

  const queryKey = ['transactions', filters] as const;

  const query = useQuery({
    queryKey,
    queryFn: () => getTransactions(filters),
    placeholderData: (prev) => prev,
  });

  const updateFilters = useCallback((updates: Partial<TransactionFilters>) => {
    setSearchParams((prev) => {
      const current = filtersFromParams(prev);
      const merged: TransactionFilters = {
        ...current,
        ...updates,
        // Reset to page 1 when filters change (unless explicitly setting page)
        page: updates.page !== undefined ? updates.page : 1,
      };
      return filtersToParams(merged);
    }, { replace: true });
  }, [setSearchParams]);

  const resetFilters = useCallback(() => {
    setSearchParams({}, { replace: true });
  }, [setSearchParams]);

  const setPage = useCallback((page: number) => {
    setSearchParams((prev) => {
      const current = filtersFromParams(prev);
      return filtersToParams({ ...current, page });
    }, { replace: true });
  }, [setSearchParams]);

  return {
    transactions: query.data?.data ?? [],
    total: query.data?.total ?? 0,
    page: query.data?.page ?? 1,
    pageSize: query.data?.pageSize ?? 50,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    error: query.error,
    filters,
    updateFilters,
    resetFilters,
    setPage,
  };
}

export function useUpdateCategory() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, category }: { id: number; category: string }) =>
      updateCategory(id, category),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      queryClient.invalidateQueries({ queryKey: ['review-issues'] });
      queryClient.invalidateQueries({ queryKey: ['monthly-reconciliation'] });
      // A category change moves money between budget lines.
      queryClient.invalidateQueries({ queryKey: ['budget-plan'] });
      queryClient.invalidateQueries({ queryKey: ['budget-status'] });
    },
  });
}

/**
 * Flip the work-related flag on a transaction. Tagged spend is excluded from
 * personal analytics, budgets and reports, so every surface that aggregates
 * spending has to be invalidated alongside the list itself.
 */
export function useToggleWorkRelated() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: number) => toggleWorkRelated(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      queryClient.invalidateQueries({ queryKey: ['work-expenses'] });
      queryClient.invalidateQueries({ queryKey: ['analytics'] });
      queryClient.invalidateQueries({ queryKey: ['monthly-reconciliation'] });
    },
  });
}

/** Categorising rows changes spending totals everywhere, so refresh every aggregate view. */
export function useAutoCategorize() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: autoCategorize,
    onSuccess: () => {
      void queryClient.invalidateQueries();
    },
  });
}

export function useReEnrichTransactions() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: reEnrichTransactions,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      queryClient.invalidateQueries({ queryKey: ['review-issues'] });
      queryClient.invalidateQueries({ queryKey: ['monthly-reconciliation'] });
    },
  });
}
