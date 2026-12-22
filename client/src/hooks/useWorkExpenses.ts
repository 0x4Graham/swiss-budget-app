import { useQuery } from '@tanstack/react-query';
import { getWorkExpenseSummary } from '@/api/workExpenses';

export function useWorkExpenses(dateFrom?: string, dateTo?: string) {
  return useQuery({
    queryKey: ['work-expenses', dateFrom, dateTo],
    queryFn: () => getWorkExpenseSummary(dateFrom, dateTo),
    staleTime: 5 * 60 * 1000,
  });
}
