import { useQuery } from '@tanstack/react-query';
import {
  getSpendingByCategory,
  getCategoryTrends,
  getDailySpending,
  getTopMerchants,
  searchMerchants,
  getCurrencyBreakdown,
  getMonthlySummary,
  getCategoryTransactions,
  getFxImpact,
} from '@/api/analytics.js';

export function useSpendingByCategory(dateFrom: string, dateTo: string) {
  return useQuery({
    queryKey: ['analytics', 'spending-by-category', dateFrom, dateTo],
    queryFn: () => getSpendingByCategory(dateFrom, dateTo),
    staleTime: 5 * 60 * 1000,
    enabled: !!dateFrom && !!dateTo,
  });
}

export function useCategoryTrends(dateFrom: string, dateTo: string) {
  return useQuery({
    queryKey: ['analytics', 'category-trends', dateFrom, dateTo],
    queryFn: () => getCategoryTrends(dateFrom, dateTo),
    staleTime: 5 * 60 * 1000,
    enabled: !!dateFrom && !!dateTo,
  });
}

export function useDailySpending(dateFrom: string, dateTo: string) {
  return useQuery({
    queryKey: ['analytics', 'daily-spending', dateFrom, dateTo],
    queryFn: () => getDailySpending(dateFrom, dateTo),
    staleTime: 5 * 60 * 1000,
    enabled: !!dateFrom && !!dateTo,
  });
}

export function useCategoryTransactions(dateFrom: string, dateTo: string, category: string | null) {
  return useQuery({
    queryKey: ['analytics', 'category-transactions', dateFrom, dateTo, category],
    queryFn: () => getCategoryTransactions(dateFrom, dateTo, category!),
    staleTime: 5 * 60 * 1000,
    enabled: !!dateFrom && !!dateTo && !!category,
  });
}

export function useTopMerchants(dateFrom: string, dateTo: string, category?: string | null) {
  return useQuery({
    queryKey: ['analytics', 'top-merchants', dateFrom, dateTo, category ?? null],
    queryFn: () => getTopMerchants(dateFrom, dateTo, category ?? undefined),
    staleTime: 5 * 60 * 1000,
    enabled: !!dateFrom && !!dateTo,
  });
}

export function useMerchantSearch(dateFrom: string, dateTo: string, q: string | null) {
  return useQuery({
    queryKey: ['analytics', 'merchant-search', dateFrom, dateTo, q ?? null],
    queryFn: () => searchMerchants(dateFrom, dateTo, q!),
    staleTime: 5 * 60 * 1000,
    enabled: !!dateFrom && !!dateTo && !!q,
  });
}

export function useCurrencyBreakdown(dateFrom: string, dateTo: string) {
  return useQuery({
    queryKey: ['analytics', 'currency-breakdown', dateFrom, dateTo],
    queryFn: () => getCurrencyBreakdown(dateFrom, dateTo),
    staleTime: 5 * 60 * 1000,
    enabled: !!dateFrom && !!dateTo,
  });
}

export function useMonthlySummary(dateFrom: string, dateTo: string) {
  return useQuery({
    queryKey: ['analytics', 'monthly-summary', dateFrom, dateTo],
    queryFn: () => getMonthlySummary(dateFrom, dateTo),
    staleTime: 5 * 60 * 1000,
    enabled: !!dateFrom && !!dateTo,
  });
}

export function useFxImpact(dateFrom: string, dateTo: string) {
  return useQuery({
    queryKey: ['analytics', 'fx-impact', dateFrom, dateTo],
    queryFn: () => getFxImpact(dateFrom, dateTo),
    staleTime: 5 * 60 * 1000,
    enabled: !!dateFrom && !!dateTo,
  });
}
