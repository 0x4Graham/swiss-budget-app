import { useQuery } from '@tanstack/react-query';
import { getMonthlyReconciliation, getMonthlySummary, getTrend } from '@/api/monthly.js';

export function useMonthly(year: number, month: number) {
  return useQuery({
    queryKey: ['monthly', year, month],
    queryFn: () => getMonthlySummary(year, month),
    staleTime: 5 * 60 * 1000,
    enabled: year > 0 && month >= 1 && month <= 12,
  });
}

export function useMonthlyTrend(months: number = 12) {
  return useQuery({
    queryKey: ['monthly-trend', months],
    queryFn: () => getTrend(months),
    staleTime: 5 * 60 * 1000,
    enabled: months >= 1,
  });
}

export function useMonthlyReconciliation(year: number, month: number) {
  return useQuery({
    queryKey: ['monthly-reconciliation', year, month],
    queryFn: () => getMonthlyReconciliation(year, month),
    staleTime: 5 * 60 * 1000,
    enabled: year > 0 && month >= 1 && month <= 12,
  });
}
