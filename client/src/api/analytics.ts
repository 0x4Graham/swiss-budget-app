import { api } from './client.js';

export interface CategorySpending {
  category: string;
  amount: number;
}

export interface CategoryTrendPoint {
  month: string;
  category: string;
  amount: number;
}

export interface DailySpending {
  date: string;
  amount: number;
}

export interface CategoryTransaction {
  id: number;
  date: string;
  merchant: string | null;
  description: string;
  amount: number;
  currency: string;
  source: string;
  isWorkRelated: boolean;
}

export interface MerchantSpending {
  merchant: string;
  amount: number;
  count: number;
  category: string | null;
}

export interface MerchantSearchResult {
  merchant: string;
  amount: number;
  count: number;
  lastDate: string;
}

export interface CurrencyBreakdown {
  currency: string;
  amount: number;
  amountChf: number;
  count: number;
}

export interface MonthlySummary {
  totalSpending: number;
  totalIncome: number;
  netSavings: number;
  transactionCount: number;
  avgTransaction: number;
  topCategory: string | null;
  topCategoryAmount: number;
}

export async function getSpendingByCategory(
  dateFrom: string,
  dateTo: string,
): Promise<CategorySpending[]> {
  const res = await api.get<{ success: boolean; data: CategorySpending[] }>(
    '/analytics/spending-by-category',
    { params: { dateFrom, dateTo } },
  );
  return res.data.data;
}

export async function getCategoryTrends(
  dateFrom: string,
  dateTo: string,
): Promise<CategoryTrendPoint[]> {
  const res = await api.get<{ success: boolean; data: CategoryTrendPoint[] }>(
    '/analytics/category-trends',
    { params: { dateFrom, dateTo } },
  );
  return res.data.data;
}

export async function getDailySpending(
  dateFrom: string,
  dateTo: string,
): Promise<DailySpending[]> {
  const res = await api.get<{ success: boolean; data: DailySpending[] }>(
    '/analytics/daily-spending',
    { params: { dateFrom, dateTo } },
  );
  return res.data.data;
}

export async function getCategoryTransactions(
  dateFrom: string,
  dateTo: string,
  category: string,
): Promise<CategoryTransaction[]> {
  const res = await api.get<{ success: boolean; data: CategoryTransaction[] }>(
    '/analytics/category-transactions',
    { params: { dateFrom, dateTo, category } },
  );
  return res.data.data;
}

export async function getTopMerchants(
  dateFrom: string,
  dateTo: string,
  category?: string,
): Promise<MerchantSpending[]> {
  const params: Record<string, string> = { dateFrom, dateTo };
  if (category) params.category = category;
  const res = await api.get<{ success: boolean; data: MerchantSpending[] }>(
    '/analytics/top-merchants',
    { params },
  );
  return res.data.data;
}

export async function searchMerchants(
  dateFrom: string,
  dateTo: string,
  q: string,
): Promise<MerchantSearchResult[]> {
  const res = await api.get<{ success: boolean; data: MerchantSearchResult[] }>(
    '/analytics/merchant-search',
    { params: { dateFrom, dateTo, q } },
  );
  return res.data.data;
}

export async function getCurrencyBreakdown(
  dateFrom: string,
  dateTo: string,
): Promise<CurrencyBreakdown[]> {
  const res = await api.get<{ success: boolean; data: CurrencyBreakdown[] }>(
    '/analytics/currency-breakdown',
    { params: { dateFrom, dateTo } },
  );
  return res.data.data;
}

export interface FxImpactItem {
  currency: string;
  transactionCount: number;
  totalOriginal: number;
  totalChfPaid: number;
  avgRatePaid: number;
  midMarketRate: number;
  totalAtMidMarket: number;
  fxCostChf: number;
  fxCostPct: number;
}

export async function getFxImpact(
  dateFrom: string,
  dateTo: string,
): Promise<FxImpactItem[]> {
  const res = await api.get<{ success: boolean; data: FxImpactItem[] }>(
    '/analytics/fx-impact',
    { params: { dateFrom, dateTo } },
  );
  return res.data.data;
}

export async function getMonthlySummary(
  dateFrom: string,
  dateTo: string,
): Promise<MonthlySummary> {
  const res = await api.get<{ success: boolean; data: MonthlySummary }>(
    '/analytics/monthly-summary',
    { params: { dateFrom, dateTo } },
  );
  return res.data.data;
}
