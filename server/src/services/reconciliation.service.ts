import { and, eq, gte, lt, sql } from 'drizzle-orm';
import { db } from '../db/connection.js';
import * as schema from '../db/schema.js';
import { changesAccountBalance } from '../utils/savings-pot.js';

export interface ReconciliationAccountResult {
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

function monthBounds(year: number, month: number) {
  const start = `${year}-${String(month).padStart(2, '0')}-01`;
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  const end = `${nextYear}-${String(nextMonth).padStart(2, '0')}-01`;
  return { start, end };
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100;
}

export async function getReconciliation(year: number, month: number) {
  const { start, end } = monthBounds(year, month);
  const accounts = await db.select().from(schema.accounts);
  const balances = await db
    .select()
    .from(schema.statementBalances)
    .where(and(eq(schema.statementBalances.year, year), eq(schema.statementBalances.month, month)));

  const movementRows = await db
    .select({
      accountId: schema.transactions.accountId,
      currency: schema.transactions.currency,
      movement: sql<number>`coalesce(sum(${schema.transactions.amount}), 0)`,
      count: sql<number>`count(*)`,
    })
    .from(schema.transactions)
    .where(
      and(
        gte(schema.transactions.date, start),
        lt(schema.transactions.date, end),
        eq(schema.transactions.isDuplicate, false),
        changesAccountBalance(),
      ),
    )
    .groupBy(schema.transactions.accountId, schema.transactions.currency);

  const balanceByAccount = new Map(balances.map((balance) => [balance.accountId, balance]));
  const movementByAccountCurrency = new Map(
    movementRows
      .filter((row) => row.accountId !== null)
      .map((row) => [`${row.accountId}:${row.currency}`, row]),
  );

  const accountResults: ReconciliationAccountResult[] = accounts.map((account) => {
    const balance = balanceByAccount.get(account.id);
    const movement = movementByAccountCurrency.get(`${account.id}:${account.currency}`);
    const importedMovement = roundMoney(movement?.movement ?? 0);
    const expectedClosing = balance ? roundMoney(balance.openingBalance + importedMovement) : null;
    const difference = balance ? roundMoney(balance.closingBalance - (expectedClosing ?? 0)) : null;
    const status = !balance ? 'missing_statement' : Math.abs(difference ?? 0) <= 0.01 ? 'matched' : 'off';

    return {
      accountId: account.id,
      accountName: account.name,
      source: account.source,
      currency: account.currency,
      transactionCount: movement?.count ?? 0,
      importedMovement,
      statementOpening: balance?.openingBalance ?? null,
      statementClosing: balance?.closingBalance ?? null,
      expectedClosing,
      difference,
      status,
      notes: balance?.notes ?? null,
    };
  });

  return {
    year,
    month,
    accounts: accountResults,
    matchedCount: accountResults.filter((account) => account.status === 'matched').length,
    offCount: accountResults.filter((account) => account.status === 'off').length,
    missingCount: accountResults.filter((account) => account.status === 'missing_statement').length,
  };
}

export async function upsertStatementBalance(data: {
  accountId: number;
  year: number;
  month: number;
  openingBalance: number;
  closingBalance: number;
  currency: string;
  notes?: string | null;
}) {
  const now = new Date().toISOString();
  const [row] = await db
    .insert(schema.statementBalances)
    .values({
      accountId: data.accountId,
      year: data.year,
      month: data.month,
      openingBalance: data.openingBalance,
      closingBalance: data.closingBalance,
      currency: data.currency,
      notes: data.notes ?? null,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [
        schema.statementBalances.accountId,
        schema.statementBalances.year,
        schema.statementBalances.month,
      ],
      set: {
        openingBalance: data.openingBalance,
        closingBalance: data.closingBalance,
        currency: data.currency,
        notes: data.notes ?? null,
        updatedAt: now,
      },
    })
    .returning();

  return row;
}
