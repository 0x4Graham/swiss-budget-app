import { api } from './client';

export interface WorkExpenseCategory {
  category: string;
  amount: number;
  count: number;
}

export interface WorkExpenseMonth {
  month: string;
  amount: number;
}

export interface WorkExpenseTransaction {
  id: number;
  date: string;
  merchant: string | null;
  description: string;
  amount: number;
  amountChf: number;
  currency: string;
  category: string | null;
}

export interface WorkExpenseSummary {
  totalAmount: number;
  transactionCount: number;
  byCategory: WorkExpenseCategory[];
  byMonth: WorkExpenseMonth[];
  transactions: WorkExpenseTransaction[];
}

export async function getWorkExpenseSummary(dateFrom?: string, dateTo?: string): Promise<WorkExpenseSummary> {
  const params: Record<string, string> = {};
  if (dateFrom) params.dateFrom = dateFrom;
  if (dateTo) params.dateTo = dateTo;
  const res = await api.get<{ success: boolean; data: WorkExpenseSummary }>(
    '/work-expenses/summary',
    { params },
  );
  return res.data.data;
}

export type ExpenseMatchStatus = 'matched' | 'amount-only' | 'possible' | 'already' | 'unmatched';

export interface ExpenseMatch {
  line: {
    index: number;
    date: string;
    merchant: string;
    originalAmount: number;
    originalCurrency: string;
    reportAmount: number | null;
    category: string | null;
    description: string | null;
  };
  status: ExpenseMatchStatus;
  transaction: {
    id: number;
    date: string;
    source: string;
    merchant: string | null;
    description: string;
    amount: number;
    currency: string;
    amountChf: number | null;
    foreignCurrency: string | null;
    foreignAmount: number | null;
  } | null;
}

export interface ExpenseReportPreview {
  fileName: string;
  lines: ExpenseMatch[];
  counts: Record<ExpenseMatchStatus, number>;
  reportTotal: number | null;
  errors: string[];
}

/** Upload an expense report; returns its lines matched to card payments. Changes nothing. */
export async function previewExpenseReport(file: File): Promise<ExpenseReportPreview> {
  const form = new FormData();
  form.append('file', file);
  const res = await api.post<{ success: boolean; data: ExpenseReportPreview }>('/work-expenses/report', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data.data;
}

export async function applyExpenseMatches(transactionIds: number[]): Promise<{ flagged: number }> {
  const res = await api.post<{ success: boolean; data: { flagged: number } }>('/work-expenses/report/apply', { transactionIds });
  return res.data.data;
}
