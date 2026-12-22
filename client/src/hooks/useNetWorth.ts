import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { fetchNetWorth, fetchPortfolioOverview, fetchNetWorthAttribution, fetchNetWorthHistory, takeSnapshot, fetchNetWorthProjection } from '@/api/networth';
import type { ProjectionParams } from '@/api/networth';

export function usePortfolioOverview() {
  return useQuery({
    queryKey: ['networth', 'portfolio'],
    queryFn: fetchPortfolioOverview,
    staleTime: 60_000,
  });
}

export function useNetWorth() {
  return useQuery({
    queryKey: ['networth'],
    queryFn: fetchNetWorth,
    staleTime: 60_000, // 1 min — live calculation is expensive
  });
}

export function useNetWorthHistory() {
  return useQuery({
    queryKey: ['networth', 'history'],
    queryFn: fetchNetWorthHistory,
  });
}

export function useNetWorthProjection(params: ProjectionParams = {}) {
  return useQuery({
    queryKey: ['networth', 'projection', params],
    queryFn: () => fetchNetWorthProjection(params),
    staleTime: 5 * 60_000, // 5 min
  });
}

export function useNetWorthAttribution() {
  return useQuery({
    queryKey: ['networth', 'attribution'],
    queryFn: fetchNetWorthAttribution,
  });
}

export function useTakeSnapshot() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: takeSnapshot,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['networth', 'history'] });
    },
  });
}
