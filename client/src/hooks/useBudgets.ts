import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getBudgets,
  createBudget,
  updateBudget,
  deleteBudget,
  getBudgetStatus,
  getBudgetPlan,
  getUpcoming,
} from '@/api/budgets.js';

export function useBudgets() {
  return useQuery({
    queryKey: ['budgets'],
    queryFn: getBudgets,
    staleTime: 5 * 60 * 1000,
  });
}

export function useBudgetStatus(year: number, month: number) {
  return useQuery({
    queryKey: ['budget-status', year, month],
    queryFn: () => getBudgetStatus(year, month),
    staleTime: 5 * 60 * 1000,
    enabled: year > 0 && month >= 1 && month <= 12,
  });
}

export function useBudgetPlan(year: number, month: number) {
  return useQuery({
    queryKey: ['budget-plan', year, month],
    queryFn: () => getBudgetPlan(year, month),
    staleTime: 60 * 1000,
    enabled: year > 0 && month >= 1 && month <= 12,
  });
}

export function useUpcoming(days = 30) {
  return useQuery({ queryKey: ['upcoming', days], queryFn: () => getUpcoming(days), staleTime: 60 * 1000 });
}

export function useCreateBudget() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createBudget,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['budgets'] });
      void queryClient.invalidateQueries({ queryKey: ['budget-status'] });
      void queryClient.invalidateQueries({ queryKey: ['budget-plan'] });
    },
  });
}

export function useUpdateBudget() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, updates }: { id: number; updates: Partial<{ category: string; monthlyLimit: number; currency: string }> }) =>
      updateBudget(id, updates),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['budgets'] });
      void queryClient.invalidateQueries({ queryKey: ['budget-status'] });
      void queryClient.invalidateQueries({ queryKey: ['budget-plan'] });
    },
  });
}

export function useDeleteBudget() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteBudget,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['budgets'] });
      void queryClient.invalidateQueries({ queryKey: ['budget-status'] });
      void queryClient.invalidateQueries({ queryKey: ['budget-plan'] });
    },
  });
}
