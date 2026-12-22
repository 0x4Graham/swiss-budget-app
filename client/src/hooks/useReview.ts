import { useQuery } from '@tanstack/react-query';
import { getReviewInbox } from '@/api/review';

export function useReviewInbox(filters: { dateFrom?: string; dateTo?: string } = {}) {
  return useQuery({
    queryKey: ['review-issues', filters],
    queryFn: () => getReviewInbox(filters),
    staleTime: 2 * 60 * 1000,
  });
}
