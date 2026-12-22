import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchCommittee, rateHolding } from '@/api/committee';

const KEY = ['committee'];

export function useCommittee() {
  return useQuery({ queryKey: KEY, queryFn: fetchCommittee });
}

export function useRateHolding() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: rateHolding,
    onSuccess: (data) => queryClient.setQueryData(KEY, data),
  });
}
