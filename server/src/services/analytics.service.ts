import { db } from '../db/connection.js';
import * as schema from '../db/schema.js';
import { getIncomeAndInvested, getPersonalCosts } from './monthly.service.js';
import { and, eq, gte, inArray, lte, like, or, sql, isNotNull, isNull } from 'drizzle-orm';

/** Fees are spending too, as in getPersonalCosts. */
const isSpending = inArray(schema.transactions.transactionType, ['spending', 'fee']);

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
  const totals = new Map<string, number>();
  for (const cost of await getPersonalCosts(dateFrom, dateTo)) {
    if (cost.row.category == null) continue;
    totals.set(cost.row.category, (totals.get(cost.row.category) ?? 0) + cost.costChf);
  }
  return Array.from(totals, ([category, amount]) => ({ category, amount }))
    .filter((r) => r.amount > 0)
    .sort((x, y) => y.amount - x.amount);
}

export async function getCategoryTrends(
  dateFrom: string,
  dateTo: string,
): Promise<CategoryTrendPoint[]> {
  const totals = new Map<string, CategoryTrendPoint>();
  for (const cost of await getPersonalCosts(dateFrom, dateTo)) {
    if (cost.row.category == null) continue;
    const key = `${cost.month}|${cost.row.category}`;
    const point = totals.get(key) ?? { month: cost.month, category: cost.row.category, amount: 0 };
    point.amount += cost.costChf;
    totals.set(key, point);
  }
  return Array.from(totals.values())
    .filter((p) => p.amount > 0)
    .sort((x, y) => x.month.localeCompare(y.month));
}

export async function getDailySpending(
  dateFrom: string,
  dateTo: string,
): Promise<DailySpending[]> {
  const rows = await db
    .select({
      date: schema.transactions.date,
      amount: sql<number>`SUM(ABS(COALESCE(${schema.transactions.amountChf}, ${schema.transactions.amount})))`,
    })
    .from(schema.transactions)
    .where(
      and(
        gte(schema.transactions.date, dateFrom),
        lte(schema.transactions.date, dateTo),
        isSpending,
        eq(schema.transactions.isDuplicate, false),
        eq(schema.transactions.isWorkRelated, false),
      ),
    )
    .groupBy(schema.transactions.date)
    .orderBy(schema.transactions.date);

  return rows.map((r) => ({
    date: r.date,
    amount: r.amount,
  }));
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

export async function getTransactionsByCategory(
  dateFrom: string,
  dateTo: string,
  category: string,
): Promise<CategoryTransaction[]> {
  const rows = await db
    .select({
      id: schema.transactions.id,
      date: schema.transactions.date,
      merchant: schema.transactions.merchant,
      description: schema.transactions.description,
      amount: sql<number>`ABS(COALESCE(${schema.transactions.amountChf}, ${schema.transactions.amount}))`,
      currency: schema.transactions.currency,
      source: schema.transactions.source,
      isWorkRelated: schema.transactions.isWorkRelated,
    })
    .from(schema.transactions)
    .where(
      and(
        gte(schema.transactions.date, dateFrom),
        lte(schema.transactions.date, dateTo),
        isSpending,
        eq(schema.transactions.isDuplicate, false),
        eq(schema.transactions.category, category),
      ),
    )
    .orderBy(sql`${schema.transactions.date} DESC`);

  return rows.map((r) => ({
    id: r.id,
    date: r.date,
    merchant: r.merchant,
    description: r.description,
    amount: r.amount,
    currency: r.currency,
    source: r.source,
    isWorkRelated: r.isWorkRelated ?? false,
  }));
}

export async function getTopMerchants(
  dateFrom: string,
  dateTo: string,
  category?: string,
  limit = 15,
): Promise<MerchantSpending[]> {
  const conditions = [
    gte(schema.transactions.date, dateFrom),
    lte(schema.transactions.date, dateTo),
    isSpending,
    eq(schema.transactions.isDuplicate, false),
    eq(schema.transactions.isWorkRelated, false),
  ];
  if (category) {
    conditions.push(eq(schema.transactions.category, category));
  }

  const rows = await db
    .select({
      merchant: schema.transactions.merchant,
      amount: sql<number>`SUM(ABS(COALESCE(${schema.transactions.amountChf}, ${schema.transactions.amount})))`,
      count: sql<number>`COUNT(*)`,
      category: schema.transactions.category,
    })
    .from(schema.transactions)
    .where(and(...conditions))
    .groupBy(schema.transactions.merchant)
    .orderBy(sql`2 DESC`)
    .limit(limit);

  return rows
    .filter((r) => r.merchant != null && r.merchant !== '')
    .map((r) => ({
      merchant: r.merchant!,
      amount: r.amount,
      count: r.count,
      category: r.category,
    }));
}

export async function searchMerchants(
  dateFrom: string,
  dateTo: string,
  q: string,
  limit = 12,
): Promise<MerchantSearchResult[]> {
  const searchPattern = `%${q.trim()}%`;
  const merchantLabel = sql<string>`COALESCE(NULLIF(${schema.transactions.merchant}, ''), ${schema.transactions.description})`;

  const rows = await db
    .select({
      merchant: merchantLabel,
      amount: sql<number>`SUM(ABS(COALESCE(${schema.transactions.amountChf}, ${schema.transactions.amount})))`,
      count: sql<number>`COUNT(*)`,
      lastDate: sql<string>`MAX(${schema.transactions.date})`,
    })
    .from(schema.transactions)
    .where(
      and(
        gte(schema.transactions.date, dateFrom),
        lte(schema.transactions.date, dateTo),
        isSpending,
        eq(schema.transactions.isDuplicate, false),
        eq(schema.transactions.isWorkRelated, false),
        or(
          like(schema.transactions.merchant, searchPattern),
          like(schema.transactions.description, searchPattern),
        ),
      ),
    )
    .groupBy(merchantLabel)
    .orderBy(sql`2 DESC`)
    .limit(limit);

  return rows
    .filter((r) => r.merchant != null && r.merchant !== '')
    .map((r) => ({
      merchant: r.merchant,
      amount: r.amount,
      count: r.count,
      lastDate: r.lastDate,
    }));
}

export async function getCurrencyBreakdown(
  dateFrom: string,
  dateTo: string,
): Promise<CurrencyBreakdown[]> {
  const rows = await db
    .select({
      currency: schema.transactions.currency,
      amount: sql<number>`SUM(ABS(${schema.transactions.amount}))`,
      amountChf: sql<number>`SUM(ABS(COALESCE(${schema.transactions.amountChf}, ${schema.transactions.amount})))`,
      count: sql<number>`COUNT(*)`,
    })
    .from(schema.transactions)
    .where(
      and(
        gte(schema.transactions.date, dateFrom),
        lte(schema.transactions.date, dateTo),
        isSpending,
        eq(schema.transactions.isDuplicate, false),
        eq(schema.transactions.isWorkRelated, false),
      ),
    )
    .groupBy(schema.transactions.currency)
    .orderBy(sql`3 DESC`);

  return rows
    .filter((r) => r.currency != null)
    .map((r) => ({
      currency: r.currency!,
      amount: r.amount,
      amountChf: r.amountChf,
      count: r.count,
    }));
}

export async function getMonthlySummary(
  dateFrom: string,
  dateTo: string,
): Promise<MonthlySummary> {
  const costs = await getPersonalCosts(dateFrom, dateTo);

  const { income: totalIncome } = await getIncomeAndInvested(dateFrom, dateTo);

  const byCategory = await getSpendingByCategory(dateFrom, dateTo);
  const topCat = byCategory[0];

  const totalSpending = costs.reduce((sum, c) => sum + c.costChf, 0);
  const transactionCount = costs.length;

  return {
    totalSpending,
    totalIncome,
    netSavings: totalIncome - totalSpending,
    transactionCount,
    avgTransaction: transactionCount > 0 ? totalSpending / transactionCount : 0,
    topCategory: topCat?.category ?? null,
    topCategoryAmount: topCat?.amount ?? 0,
  };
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
  const baseConditions = [
    gte(schema.transactions.date, dateFrom),
    lte(schema.transactions.date, dateTo),
    eq(schema.transactions.transactionType, 'spending'),
    eq(schema.transactions.isDuplicate, false),
    eq(schema.transactions.isWorkRelated, false),
  ];

  // Case 1: Transactions with foreignCurrency/foreignAmount (cross-currency on CHF account)
  const foreignRows = await db
    .select({
      currency: schema.transactions.foreignCurrency,
      totalOriginal: sql<number>`SUM(ABS(${schema.transactions.foreignAmount}))`,
      totalChfPaid: sql<number>`SUM(ABS(COALESCE(${schema.transactions.amountChf}, ${schema.transactions.amount})))`,
      count: sql<number>`COUNT(*)`,
    })
    .from(schema.transactions)
    .where(
      and(
        ...baseConditions,
        isNotNull(schema.transactions.foreignCurrency),
        isNotNull(schema.transactions.foreignAmount),
      ),
    )
    .groupBy(schema.transactions.foreignCurrency);

  // Case 2: Transactions on non-CHF accounts without foreignCurrency
  const nonChfRows = await db
    .select({
      currency: schema.transactions.currency,
      totalOriginal: sql<number>`SUM(ABS(${schema.transactions.amount}))`,
      totalChfPaid: sql<number>`SUM(ABS(COALESCE(${schema.transactions.amountChf}, ${schema.transactions.amount})))`,
      count: sql<number>`COUNT(*)`,
    })
    .from(schema.transactions)
    .where(
      and(
        ...baseConditions,
        sql`${schema.transactions.currency} != 'CHF'`,
        isNull(schema.transactions.foreignCurrency),
        isNotNull(schema.transactions.amountChf),
      ),
    )
    .groupBy(schema.transactions.currency);

  // Merge both sets by currency
  const merged = new Map<string, { totalOriginal: number; totalChfPaid: number; count: number }>();

  for (const row of foreignRows) {
    if (!row.currency) continue;
    const existing = merged.get(row.currency);
    if (existing) {
      existing.totalOriginal += row.totalOriginal;
      existing.totalChfPaid += row.totalChfPaid;
      existing.count += row.count;
    } else {
      merged.set(row.currency, {
        totalOriginal: row.totalOriginal,
        totalChfPaid: row.totalChfPaid,
        count: row.count,
      });
    }
  }

  for (const row of nonChfRows) {
    if (!row.currency) continue;
    const existing = merged.get(row.currency);
    if (existing) {
      existing.totalOriginal += row.totalOriginal;
      existing.totalChfPaid += row.totalChfPaid;
      existing.count += row.count;
    } else {
      merged.set(row.currency, {
        totalOriginal: row.totalOriginal,
        totalChfPaid: row.totalChfPaid,
        count: row.count,
      });
    }
  }

  // Get mid-market rates from exchange_rates table
  const results: FxImpactItem[] = [];

  for (const [currency, data] of merged) {
    // Query average mid-market rate for this currency -> CHF in the date range
    const [rateRow] = await db
      .select({
        avgRate: sql<number>`AVG(${schema.exchangeRates.rate})`,
      })
      .from(schema.exchangeRates)
      .where(
        and(
          eq(schema.exchangeRates.baseCurrency, currency),
          eq(schema.exchangeRates.targetCurrency, 'CHF'),
          gte(schema.exchangeRates.date, dateFrom),
          lte(schema.exchangeRates.date, dateTo),
        ),
      );

    const avgRatePaid = data.totalOriginal > 0 ? data.totalChfPaid / data.totalOriginal : 0;
    const midMarketRate = rateRow?.avgRate ?? avgRatePaid; // fallback to effective rate if no cached rates
    const totalAtMidMarket = data.totalOriginal * midMarketRate;
    const fxCostChf = data.totalChfPaid - totalAtMidMarket;
    const fxCostPct = data.totalChfPaid > 0 ? (fxCostChf / data.totalChfPaid) * 100 : 0;

    results.push({
      currency,
      transactionCount: data.count,
      totalOriginal: data.totalOriginal,
      totalChfPaid: data.totalChfPaid,
      avgRatePaid,
      midMarketRate,
      totalAtMidMarket,
      fxCostChf,
      fxCostPct,
    });
  }

  // Sort by absolute FX cost descending
  results.sort((a, b) => Math.abs(b.fxCostChf) - Math.abs(a.fxCostChf));

  return results;
}
