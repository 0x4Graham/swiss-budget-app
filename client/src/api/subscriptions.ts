import { api } from './client.js';

export interface Subscription {
  id: number;
  merchantName: string;
  merchantPattern: string;
  category: string | null;
  frequency: string;
  currentAmount: number;
  currency: string | null;
  firstSeenDate: string | null;
  lastSeenDate: string | null;
  nextExpectedDate: string | null;
  status: string | null;
  isConfirmed: boolean | null;
  billingCycle: string | null;
  previousAmount: number | null;
  priceChangeDate: string | null;
  confidence: number | null;
  matchedTransactionCount: number | null;
  subcategory: string | null;
  notes: string | null;
}

export interface SubscriptionStats {
  monthlyRecurring: number;
  activeCount: number;
  priceCreepTotal: number;
  yoyChangePercent: number;
  subscriptionPercentOfSpending: number;
  totalMonthlySpending: number;
}

export interface CategoryBreakdownRow {
  category: string;
  count: number;
  monthlyAmount: number;
  percent: number;
}

export interface PriceIncrease {
  id: number;
  merchantName: string;
  previousAmount: number;
  currentAmount: number;
  changePercent: number;
  priceChangeDate: string | null;
}

export interface AnnualSavingsRow {
  id: number;
  merchantName: string;
  monthlyAmount: number;
  annualIfMonthly: number;
  estimatedAnnualPrice: number;
  potentialSavings: number;
}

export interface MonthlyCostPoint {
  month: string;
  amount: number;
}

export interface DetectionResult {
  detected: number;
  updated: number;
}

export async function fetchSubscriptions(): Promise<Subscription[]> {
  const res = await api.get<{ success: boolean; data: Subscription[] }>('/subscriptions');
  return res.data.data;
}

export async function detectSubscriptions(): Promise<DetectionResult> {
  const res = await api.post<{ success: boolean; data: DetectionResult }>('/subscriptions/detect');
  return res.data.data;
}

export async function fetchSubscriptionStats(): Promise<SubscriptionStats> {
  const res = await api.get<{ success: boolean; data: SubscriptionStats }>('/subscriptions/stats');
  return res.data.data;
}

export async function fetchCategoryBreakdown(): Promise<CategoryBreakdownRow[]> {
  const res = await api.get<{ success: boolean; data: CategoryBreakdownRow[] }>('/subscriptions/categories');
  return res.data.data;
}

export async function fetchPriceIncreases(): Promise<PriceIncrease[]> {
  const res = await api.get<{ success: boolean; data: PriceIncrease[] }>('/subscriptions/price-increases');
  return res.data.data;
}

export async function fetchAnnualSavings(): Promise<AnnualSavingsRow[]> {
  const res = await api.get<{ success: boolean; data: AnnualSavingsRow[] }>('/subscriptions/annual-savings');
  return res.data.data;
}

export async function fetchMonthlyCostHistory(months = 12): Promise<MonthlyCostPoint[]> {
  const res = await api.get<{ success: boolean; data: MonthlyCostPoint[] }>('/subscriptions/cost-history', {
    params: { months },
  });
  return res.data.data;
}

export async function updateSubscription(
  id: number,
  updates: Partial<Pick<Subscription, 'merchantName' | 'category' | 'status' | 'isConfirmed' | 'billingCycle' | 'notes'>>,
): Promise<Subscription> {
  const res = await api.patch<{ success: boolean; data: Subscription }>(`/subscriptions/${id}`, updates);
  return res.data.data;
}

export async function deleteSubscription(id: number): Promise<void> {
  await api.delete(`/subscriptions/${id}`);
}
