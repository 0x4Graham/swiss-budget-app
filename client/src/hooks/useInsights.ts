import { useQuery } from '@tanstack/react-query';
import { getMonthBrief } from '@/api/insights';

/** The month in a few lines. Computed live on the server, so a short stale time is enough. */
export function useMonthBrief(year: number, month: number) {
  return useQuery({
    queryKey: ['month-brief', year, month],
    queryFn: () => getMonthBrief(year, month),
    staleTime: 60 * 1000,
    enabled: year > 0 && month >= 1 && month <= 12,
  });
}
