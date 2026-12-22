import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  fetchAccounts,
  createAccount,
  updateAccount,
  deleteAccount,
  addContribution,
  fetchContributions,
  type CreateAccountPayload,
  type AddContributionPayload,
} from '@/api/pillar3a';

export function usePillar3a() {
  return useQuery({
    queryKey: ['pillar3a'],
    queryFn: fetchAccounts,
  });
}

export function useContributions(accountId: number) {
  return useQuery({
    queryKey: ['pillar3a', 'contributions', accountId],
    queryFn: () => fetchContributions(accountId),
  });
}

export function useCreatePillar3aAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateAccountPayload) => createAccount(payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['pillar3a'] });
      qc.invalidateQueries({ queryKey: ['networth'] });
    },
  });
}

export function useUpdatePillar3aAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: number;
      payload: Partial<CreateAccountPayload>;
    }) => updateAccount(id, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['pillar3a'] });
      qc.invalidateQueries({ queryKey: ['networth'] });
    },
  });
}

export function useDeletePillar3aAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteAccount(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['pillar3a'] });
      qc.invalidateQueries({ queryKey: ['networth'] });
    },
  });
}

export function useAddContribution() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...payload }: { id: number } & AddContributionPayload) =>
      addContribution(id, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['pillar3a'] });
      qc.invalidateQueries({ queryKey: ['networth'] });
    },
  });
}
