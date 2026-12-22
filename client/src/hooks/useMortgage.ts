import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  fetchMortgage,
  createMortgage,
  updateMortgage,
  fetchAmortizationLog,
  addAmortization,
  fetchProjection,
  type CreateMortgagePayload,
  type AddAmortizationPayload,
} from '@/api/mortgage';

export function useMortgage() {
  return useQuery({
    queryKey: ['mortgage'],
    queryFn: fetchMortgage,
  });
}

export function useProjection() {
  return useQuery({
    queryKey: ['mortgage', 'projection'],
    queryFn: fetchProjection,
  });
}

export function useAmortizationLog(mortgageId: number | undefined) {
  return useQuery({
    queryKey: ['mortgage', 'amortization', mortgageId],
    queryFn: () => fetchAmortizationLog(mortgageId!),
    enabled: !!mortgageId,
  });
}

export function useCreateMortgage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateMortgagePayload) => createMortgage(payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['mortgage'] });
      qc.invalidateQueries({ queryKey: ['networth'] });
    },
  });
}

export function useUpdateMortgage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: Partial<CreateMortgagePayload> }) =>
      updateMortgage(id, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['mortgage'] });
      qc.invalidateQueries({ queryKey: ['networth'] });
    },
  });
}

export function useAddAmortization() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: AddAmortizationPayload) => addAmortization(payload),
    onSuccess: (_data, variables) => {
      qc.invalidateQueries({ queryKey: ['mortgage'] });
      qc.invalidateQueries({ queryKey: ['mortgage', 'amortization', variables.mortgageId] });
      qc.invalidateQueries({ queryKey: ['mortgage', 'projection'] });
    },
  });
}
