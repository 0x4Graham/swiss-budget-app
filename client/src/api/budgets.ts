import { api } from './client.js';

export interface BudgetTarget {
  id: number;
  category: string;
  monthlyLimit: number;
  currency: string;
  isActive: boolean;
}

export interface BudgetStatus {
  id: number;
  category: string;
  limit: number;
  spent: number;
  remaining: number;
  percentUsed: number;
  currency: string;
}

export async function getBudgets(): Promise<BudgetTarget[]> {
  const res = await api.get<{ success: boolean; data: BudgetTarget[] }>('/budgets');
  return res.data.data;
}

export async function createBudget(payload: {
  category: string;
  monthlyLimit: number;
  currency?: string;
}): Promise<BudgetTarget> {
  const res = await api.post<{ success: boolean; data: BudgetTarget }>('/budgets', payload);
  return res.data.data;
}

export async function updateBudget(
  id: number,
  updates: Partial<{ category: string; monthlyLimit: number; currency: string }>,
): Promise<BudgetTarget> {
  const res = await api.patch<{ success: boolean; data: BudgetTarget }>(`/budgets/${id}`, updates);
  return res.data.data;
}

export async function deleteBudget(id: number): Promise<void> {
  await api.delete(`/budgets/${id}`);
}

export async function getBudgetStatus(year: number, month: number): Promise<BudgetStatus[]> {
  const res = await api.get<{ success: boolean; data: BudgetStatus[] }>(
    `/budgets/status/${year}/${month}`,
  );
  return res.data.data;
}

export type BudgetHealth = 'ok' | 'watch' | 'over' | 'unbudgeted';

export interface BudgetPlanCategory {
  category: string;
  budgetId: number | null;
  limit: number | null;
  spent: number;
  remaining: number | null;
  percentUsed: number | null;
  /** Median monthly spend over the previous six months. */
  typical: number;
  /** Previous six months, oldest first. */
  history: number[];
  suggestedLimit: number | null;
  /** bill = a few payments a month; flex = many small ones, where pace matters. */
  kind: 'bill' | 'flex';
  projected: number;
  status: BudgetHealth;
}

export interface BudgetPlan {
  year: number;
  month: number;
  phase: 'past' | 'current' | 'future';
  daysInMonth: number;
  daysElapsed: number;
  totals: {
    budgeted: number;
    spentBudgeted: number;
    spentUnbudgeted: number;
    spent: number;
    projected: number;
    remaining: number;
    flexPerDay: number | null;
    typical: number;
  };
  categories: BudgetPlanCategory[];
}

export async function getBudgetPlan(year: number, month: number): Promise<BudgetPlan> {
  const res = await api.get<{ success: boolean; data: BudgetPlan }>(`/budgets/plan/${year}/${month}`);
  return res.data.data;
}

export interface UpcomingItem {
  key: string;
  name: string;
  category: string | null;
  direction: 'out' | 'in';
  cadence: 'monthly' | 'quarterly' | 'yearly';
  amount: number;
  /** Your part of the amount (joint account or split bills). */
  personalAmount: number;
  lastDate: string;
  nextDate: string;
  accountId: number | null;
  occurrences: number;
  /** Negative = expected already but not seen. */
  dueInDays: number;
}

export interface Upcoming {
  days: number;
  bills: UpcomingItem[];
  income: UpcomingItem[];
  totals: { billsDue: number; billsPersonal: number; incomeExpected: number };
  accounts: Array<{ accountId: number | null; name: string; balanceChf: number | null; balanceAsOf: string | null; due: number }>;
}

export async function getUpcoming(days = 30): Promise<Upcoming> {
  const res = await api.get<{ success: boolean; data: Upcoming }>('/budgets/upcoming', { params: { days } });
  return res.data.data;
}
