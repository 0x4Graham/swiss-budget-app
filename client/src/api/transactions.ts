import { api } from './client';
import type { Transaction, TransactionFilters, PaginatedTransactions } from '../types/transaction';

export async function getTransactions(
  filters: TransactionFilters = {},
): Promise<PaginatedTransactions> {
  // Strip undefined values from filters
  const params: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== '' && value !== null) {
      params[key] = value;
    }
  }

  const { data } = await api.get('/transactions', { params });

  return {
    data: data.data as Transaction[],
    total: data.meta?.total ?? 0,
    page: data.meta?.page ?? 1,
    pageSize: data.meta?.pageSize ?? 50,
  };
}

export async function updateCategory(id: number, category: string): Promise<void> {
  await api.patch(`/transactions/${id}`, { category });
}

export async function toggleWorkRelated(id: number): Promise<{ id: number; isWorkRelated: boolean }> {
  const { data } = await api.patch(`/transactions/${id}/work-related`);
  return data.data;
}

export interface AutoCategorizeResult {
  total: number;
  categorized: number;
  retyped: number;
  treatmentsApplied: number;
  remaining: number;
}

/** Label uncategorised rows from rules and each merchant's history. */
export async function autoCategorize(): Promise<AutoCategorizeResult> {
  const { data } = await api.post('/ai/auto-categorize');
  return data.data;
}

export async function reEnrichTransactions(): Promise<{ updated: number; failed: number }> {
  const { data } = await api.post('/transactions/re-enrich');
  return data.data;
}
