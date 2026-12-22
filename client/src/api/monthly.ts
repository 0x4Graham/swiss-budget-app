import { api } from './client.js';

export interface MonthlySummary {
  year: number;
  month: number;
  totalIncome: number;
  totalSpending: number;
  totalSaved: number;
  savingsRate: number;
  totalInvested: number;
  currency: string;
}

export interface MonthlyCloseChecklistItem {
  id: string;
  label: string;
  status: 'done' | 'warning' | 'action';
  detail: string;
  actionUrl?: string;
}

export interface AccountReconciliation {
  accountId: number;
  name: string;
  source: string;
  currency: string;
  currentBalance: number | null;
  lastUpdated: string | null;
  transactionCount: number;
  monthNet: number;
  monthNetChf: number;
  estimatedOpeningBalance: number | null;
  estimatedClosingBalance: number | null;
  latestTransactionDate: string | null;
  missingChfCount: number;
  uncategorizedCount: number;
  status: 'ok' | 'warning' | 'needs_attention';
  notes: string[];
}

export interface MonthlyReconciliation {
  year: number;
  month: number;
  transactionCount: number;
  importBatchCount: number;
  uncategorizedCount: number;
  missingChfCount: number;
  unlinkedTransactionCount: number;
  workRelatedCount: number;
  accounts: AccountReconciliation[];
  checklist: MonthlyCloseChecklistItem[];
}

export async function getMonthlySummary(year: number, month: number): Promise<MonthlySummary> {
  const res = await api.get<{ success: boolean; data: MonthlySummary }>(
    `/monthly/${year}/${month}`,
  );
  return res.data.data;
}

export async function getMonthlyReconciliation(year: number, month: number): Promise<MonthlyReconciliation> {
  const res = await api.get<{ success: boolean; data: MonthlyReconciliation }>(
    `/monthly/${year}/${month}/reconciliation`,
  );
  return res.data.data;
}

export async function getTrend(months: number = 12): Promise<MonthlySummary[]> {
  const res = await api.get<{ success: boolean; data: MonthlySummary[] }>('/monthly/trend', {
    params: { months },
  });
  return res.data.data;
}
