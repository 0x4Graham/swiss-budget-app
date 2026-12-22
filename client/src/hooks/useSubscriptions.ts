import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  fetchSubscriptions,
  detectSubscriptions,
  fetchSubscriptionStats,
  fetchCategoryBreakdown,
  fetchPriceIncreases,
  fetchAnnualSavings,
  fetchMonthlyCostHistory,
  updateSubscription,
  deleteSubscription,
} from '@/api/subscriptions.js';

const SUBSCRIPTION_KEYS = {
  all: ['subscriptions'] as const,
  stats: ['subscriptions', 'stats'] as const,
  categories: ['subscriptions', 'categories'] as const,
  priceIncreases: ['subscriptions', 'price-increases'] as const,
  annualSavings: ['subscriptions', 'annual-savings'] as const,
  costHistory: (months: number) => ['subscriptions', 'cost-history', months] as const,
};

export function useSubscriptions() {
  return useQuery({
    queryKey: SUBSCRIPTION_KEYS.all,
    queryFn: fetchSubscriptions,
    staleTime: 5 * 60 * 1000,
  });
}

export function useSubscriptionStats() {
  return useQuery({
    queryKey: SUBSCRIPTION_KEYS.stats,
    queryFn: fetchSubscriptionStats,
    staleTime: 5 * 60 * 1000,
  });
}

export function useCategoryBreakdown() {
  return useQuery({
    queryKey: SUBSCRIPTION_KEYS.categories,
    queryFn: fetchCategoryBreakdown,
    staleTime: 5 * 60 * 1000,
  });
}

export function usePriceIncreases() {
  return useQuery({
    queryKey: SUBSCRIPTION_KEYS.priceIncreases,
    queryFn: fetchPriceIncreases,
    staleTime: 5 * 60 * 1000,
  });
}

export function useAnnualSavings() {
  return useQuery({
    queryKey: SUBSCRIPTION_KEYS.annualSavings,
    queryFn: fetchAnnualSavings,
    staleTime: 5 * 60 * 1000,
  });
}

export function useMonthlyCostHistory(months = 12) {
  return useQuery({
    queryKey: SUBSCRIPTION_KEYS.costHistory(months),
    queryFn: () => fetchMonthlyCostHistory(months),
    staleTime: 5 * 60 * 1000,
  });
}

function invalidateAll(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: ['subscriptions'] });
}

export function useDetectSubscriptions() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: detectSubscriptions,
    onSuccess: () => invalidateAll(queryClient),
  });
}

export function useUpdateSubscription() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, updates }: { id: number; updates: Parameters<typeof updateSubscription>[1] }) =>
      updateSubscription(id, updates),
    onSuccess: () => invalidateAll(queryClient),
  });
}

export function useDeleteSubscription() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteSubscription,
    onSuccess: () => invalidateAll(queryClient),
  });
}
