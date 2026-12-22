import { and, eq, gte, lte, sql } from 'drizzle-orm';
import { db } from '../db/connection.js';
import * as schema from '../db/schema.js';

type ReviewSeverity = 'action' | 'warning' | 'info';

export interface ReviewIssueTransaction {
  id: number;
  accountId: number | null;
  source: string;
  date: string;
  description: string;
  merchant: string | null;
  amount: number;
  currency: string;
  amountChf: number | null;
  category: string | null;
  transactionType: string | null;
  isWorkRelated: boolean | null;
}

export interface ReviewIssueGroup {
  id: string;
  title: string;
  severity: ReviewSeverity;
  count: number;
  summary: string;
  actionLabel: string;
  actionUrl: string;
  transactions: ReviewIssueTransaction[];
}

export interface ReviewInboxResult {
  dateFrom: string | null;
  dateTo: string | null;
  totalIssues: number;
  groups: ReviewIssueGroup[];
}

interface ReviewFilters {
  dateFrom?: string;
  dateTo?: string;
}

function buildDateWhere(filters: ReviewFilters) {
  const conditions = [eq(schema.transactions.isDuplicate, false)];
  if (filters.dateFrom) conditions.push(gte(schema.transactions.date, filters.dateFrom));
  if (filters.dateTo) conditions.push(lte(schema.transactions.date, filters.dateTo));
  return and(...conditions);
}

function toIssueTransaction(row: typeof schema.transactions.$inferSelect): ReviewIssueTransaction {
  return {
    id: row.id,
    accountId: row.accountId,
    source: row.source,
    date: row.date,
    description: row.description,
    merchant: row.merchant,
    amount: row.amount,
    currency: row.currency,
    amountChf: row.amountChf,
    category: row.category,
    transactionType: row.transactionType,
    isWorkRelated: row.isWorkRelated,
  };
}

function transactionUrl(filters: Record<string, string | number | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined) params.set(key, String(value));
  }
  return `/transactions?${params.toString()}`;
}

export async function getReviewInbox(filters: ReviewFilters = {}): Promise<ReviewInboxResult> {
  const dateWhere = buildDateWhere(filters);

  const rows = await db
    .select()
    .from(schema.transactions)
    .where(dateWhere)
    .orderBy(sql`abs(coalesce(${schema.transactions.amountChf}, ${schema.transactions.amount})) desc`)
    .limit(1000);

  const unlinked = rows.filter((row) => row.accountId === null);
  const uncategorized = rows.filter((row) => row.transactionType === 'spending' && !row.category);
  const missingChf = rows.filter((row) => row.currency !== 'CHF' && row.amountChf === null);
  const largeTransactions = rows
    .filter((row) => Math.abs(row.amountChf ?? row.amount) >= 500 && row.transactionType === 'spending')
    .slice(0, 25);

  const duplicateCandidates = await db
    .select({
      source: schema.transactions.source,
      date: schema.transactions.date,
      amount: schema.transactions.amount,
      count: sql<number>`count(*)`,
    })
    .from(schema.transactions)
    .where(dateWhere)
    .groupBy(schema.transactions.source, schema.transactions.date, schema.transactions.amount)
    .having(sql`count(*) > 1`);

  const duplicateKeys = new Set(
    duplicateCandidates.map((row) => `${row.source}:${row.date}:${row.amount}`),
  );
  const duplicates = rows.filter((row) => duplicateKeys.has(`${row.source}:${row.date}:${row.amount}`));

  const groups: ReviewIssueGroup[] = [
    {
      id: 'uncategorized',
      title: 'Uncategorized spending',
      severity: 'action',
      count: uncategorized.length,
      summary: 'Spending transactions that need a category before reports and budgets feel trustworthy.',
      actionLabel: 'Review categories',
      actionUrl: transactionUrl({
        dateFrom: filters.dateFrom,
        dateTo: filters.dateTo,
        transactionType: 'spending',
      }),
      transactions: uncategorized.slice(0, 25).map(toIssueTransaction),
    },
    {
      id: 'missing-chf',
      title: 'Missing CHF conversions',
      severity: 'warning',
      count: missingChf.length,
      summary: 'Foreign-currency transactions without CHF values can distort totals and comparisons.',
      actionLabel: 'Open transactions',
      actionUrl: transactionUrl({
        dateFrom: filters.dateFrom,
        dateTo: filters.dateTo,
      }),
      transactions: missingChf.slice(0, 25).map(toIssueTransaction),
    },
    {
      id: 'unlinked',
      title: 'Unlinked transactions',
      severity: 'action',
      count: unlinked.length,
      summary: 'Transactions without an account link make account-level reconciliation weaker.',
      actionLabel: 'Open transactions',
      actionUrl: transactionUrl({
        dateFrom: filters.dateFrom,
        dateTo: filters.dateTo,
      }),
      transactions: unlinked.slice(0, 25).map(toIssueTransaction),
    },
    {
      id: 'duplicates',
      title: 'Possible duplicates',
      severity: 'warning',
      count: duplicates.length,
      summary: 'Same-source transactions with the same date and amount. These are candidates, not automatic matches.',
      actionLabel: 'Inspect duplicates',
      actionUrl: transactionUrl({
        dateFrom: filters.dateFrom,
        dateTo: filters.dateTo,
      }),
      transactions: duplicates.slice(0, 25).map(toIssueTransaction),
    },
    {
      id: 'large-spend',
      title: 'Large spending transactions',
      severity: 'info',
      count: largeTransactions.length,
      summary: 'High-value spending worth a quick sanity check before closing the month.',
      actionLabel: 'Inspect large spend',
      actionUrl: transactionUrl({
        dateFrom: filters.dateFrom,
        dateTo: filters.dateTo,
        transactionType: 'spending',
        amountMin: 500,
      }),
      transactions: largeTransactions.map(toIssueTransaction),
    },
  ];

  return {
    dateFrom: filters.dateFrom ?? null,
    dateTo: filters.dateTo ?? null,
    totalIssues: groups.reduce((sum, group) => sum + group.count, 0),
    groups,
  };
}
