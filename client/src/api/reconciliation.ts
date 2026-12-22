import { api } from './client';

export interface ReconciliationAccount {
  accountId: number;
  accountName: string;
  source: string;
  currency: string;
  transactionCount: number;
  importedMovement: number;
  statementOpening: number | null;
  statementClosing: number | null;
  expectedClosing: number | null;
  difference: number | null;
  status: 'missing_statement' | 'matched' | 'off';
  notes: string | null;
}

export interface ReconciliationResult {
  year: number;
  month: number;
  accounts: ReconciliationAccount[];
  matchedCount: number;
  offCount: number;
  missingCount: number;
}

export async function fetchReconciliation(year: number, month: number): Promise<ReconciliationResult> {
  const { data } = await api.get(`/reconciliation/${year}/${month}`);
  return data.data;
}

export async function saveStatementBalance(payload: {
  accountId: number;
  year: number;
  month: number;
  openingBalance: number;
  closingBalance: number;
  currency: string;
  notes?: string | null;
}) {
  const { data } = await api.post('/reconciliation/statement', payload);
  return data.data;
}
