import { api } from './client';

export interface Pillar3aAccount {
  id: number;
  provider: string;
  accountNumber: string | null;
  strategy: string | null;
  currentBalance: number | null;
  linkedToMortgage: boolean | null;
  linkedMortgageId: number | null;
  lastUpdated: string | null;
  annualContribution: number | null;
  ytdContribution: number | null;
  isExcluded: boolean | null;
}

export interface Pillar3aContribution {
  id: number;
  accountId: number;
  date: string;
  amount: number;
  mortgageTrancheId: number | null;
  notes: string | null;
}

export interface Pillar3aMeta {
  limit: number;
  year: number;
  totalYtd: number;
}

export interface CreateAccountPayload {
  provider: string;
  accountNumber?: string;
  strategy?: string;
  currentBalance?: number;
  linkedToMortgage?: boolean;
  linkedMortgageId?: number | null;
}

export interface AddContributionPayload {
  amount: number;
  date?: string;
  mortgageTrancheId?: number;
  notes?: string;
}

export async function fetchAccounts(): Promise<{ accounts: Pillar3aAccount[]; meta: Pillar3aMeta }> {
  const res = await api.get<{
    success: boolean;
    data: Pillar3aAccount[];
    meta: Pillar3aMeta;
  }>('/pillar3a');
  return { accounts: res.data.data, meta: res.data.meta };
}

export async function createAccount(payload: CreateAccountPayload): Promise<Pillar3aAccount> {
  const res = await api.post<{ success: boolean; data: Pillar3aAccount }>('/pillar3a', payload);
  return res.data.data;
}

export async function updateAccount(
  id: number,
  payload: Partial<CreateAccountPayload>,
): Promise<Pillar3aAccount> {
  const res = await api.patch<{ success: boolean; data: Pillar3aAccount }>(
    `/pillar3a/${id}`,
    payload,
  );
  return res.data.data;
}

export async function deleteAccount(id: number): Promise<void> {
  await api.delete(`/pillar3a/${id}`);
}

export async function addContribution(
  id: number,
  payload: AddContributionPayload,
): Promise<Pillar3aAccount> {
  const res = await api.post<{ success: boolean; data: Pillar3aAccount }>(
    `/pillar3a/${id}/contribution`,
    payload,
  );
  return res.data.data;
}

export async function fetchContributions(accountId: number): Promise<Pillar3aContribution[]> {
  const res = await api.get<{ success: boolean; data: Pillar3aContribution[] }>(
    `/pillar3a/${accountId}/contributions`,
  );
  return res.data.data;
}
