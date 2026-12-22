/**
 * Characterization tests for monthly.service — the personal-cost view (joint
 * 50/50 share, per-row share override, refunds, spread bills), the monthly
 * summary (always computed live), and the month-close reconciliation.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const testDir = await vi.hoisted(async () => {
  const { createTempDbDir } = await import('../test-utils/db.js');
  return createTempDbDir('monthly-service-test');
});

vi.mock('../external/fx-rates.client.js', () => ({
  fetchRate: vi.fn(async (_date: string, from: string) => (from === 'USD' ? 0.9 : 1)),
  fetchLatestRates: vi.fn(),
}));

import { db, sqlite } from '../db/connection.js';
import * as schema from '../db/schema.js';
import { getMonthlyReconciliation, getMonthlySummary, getPersonalCosts } from './monthly.service.js';
import { clearAllTables, closeAndRemove, migrateTestDb } from '../test-utils/db.js';

type TxInsert = typeof schema.transactions.$inferInsert;
const tx = (v: Partial<TxInsert> & Pick<TxInsert, 'date' | 'amount'>): TxInsert => ({
  source: 'test',
  description: v.description ?? `tx ${v.date} ${v.amount}`,
  currency: 'CHF',
  transactionType: 'spending',
  ...v,
});

const PERSONAL = 1;
const JOINT = 2;

beforeAll(() => migrateTestDb(db));
beforeEach(() => {
  clearAllTables(sqlite);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-06-15T10:00:00Z'));
});
afterEach(() => vi.useRealTimers());
afterAll(() => closeAndRemove(sqlite, testDir));

async function seedAccounts() {
  await db.insert(schema.accounts).values([
    { id: PERSONAL, name: 'Personal', source: 'yuh', currency: 'CHF', currentBalance: 10000 },
    { id: JOINT, name: 'Household', source: 'zkb', currency: 'CHF', currentBalance: 5000, isJoint: true, personalShare: 0.5 },
  ]);
}

/** March 2026 personal-cost fixture. Expected March cost per row in the trailing comment. */
async function seedCosts() {
  await seedAccounts();
  await db.insert(schema.transactions).values([
    tx({ description: 'a groceries', accountId: PERSONAL, date: '2026-03-05', amount: -100 }), // 100
    tx({ description: 'b joint groceries', accountId: JOINT, date: '2026-03-06', amount: -200 }), // 200 × 0.5 = 100
    tx({ description: 'c car insurance (shared, paid personally)', accountId: PERSONAL, date: '2026-03-07', amount: -80, personalShare: 0.5 }), // 40
    tx({ description: 'd joint row overridden to fully personal', accountId: JOINT, date: '2026-03-08', amount: -60, personalShare: 1 }), // 60
    tx({ description: 'e joint refund', accountId: JOINT, date: '2026-03-09', amount: 30, transactionType: 'refund' }), // -15
    tx({ description: 'f EUR with CHF value', accountId: PERSONAL, date: '2026-03-10', amount: -50, currency: 'EUR', amountChf: -47 }), // 47
    tx({ description: 'g USD without CHF value', accountId: PERSONAL, date: '2026-03-11', amount: -20, currency: 'USD', amountChf: null }), // 18 (converted at 0.90)
    tx({ description: 'h work expense', accountId: PERSONAL, date: '2026-03-12', amount: -500, isWorkRelated: true }), // excluded
    tx({ description: 'i duplicate', accountId: PERSONAL, date: '2026-03-13', amount: -70, isDuplicate: true }), // excluded
    tx({ description: 'j transfer', accountId: PERSONAL, date: '2026-03-14', amount: -1000, transactionType: 'transfer' }), // excluded
    tx({ description: 'k salary', accountId: PERSONAL, date: '2026-03-25', amount: 5000, transactionType: 'income' }), // excluded
    tx({ description: 'l quarterly tax Feb–Apr', accountId: JOINT, date: '2026-04-10', amount: -900, spreadStart: '2026-02', spreadMonths: 3 }), // 150 / month
    tx({ description: 'm annual membership', accountId: PERSONAL, date: '2026-01-20', amount: -1200, spreadMonths: 12 }), // 100 / month Jan–Dec
    tx({ description: 'n month end', accountId: PERSONAL, date: '2026-03-31', amount: -40 }), // 40
    tx({ description: 'o next month', accountId: PERSONAL, date: '2026-04-01', amount: -999 }), // excluded
    tx({ description: 'p unlinked', accountId: null, date: '2026-03-15', amount: -10 }), // 10
    tx({ description: 'q null work flag', accountId: PERSONAL, date: '2026-03-16', amount: -33, isWorkRelated: null }), // excluded (!)
    tx({ description: 'r old spread', accountId: PERSONAL, date: '2025-01-05', amount: -300, spreadMonths: 3 }), // none in 2026
  ]);
}

const byDesc = (costs: Awaited<ReturnType<typeof getPersonalCosts>>) =>
  Object.fromEntries(costs.map((c) => [c.row.description.split(' ')[0]!, c.costChf]));

describe('getPersonalCosts', () => {
  it('applies account share, row-level share override, refunds and spreads for a month', async () => {
    await seedCosts();
    const costs = await getPersonalCosts('2026-03-01', '2026-03-31');
    expect(byDesc(costs)).toEqual({
      a: 100,
      b: 100,
      c: 40,
      d: 60,
      e: -15,
      f: 47,
      // amountChf missing: converted at the rate for its date (0.90 in this test), not taken as CHF.
      g: 18,
      l: 150,
      m: 100,
      n: 40,
      p: 10,
    });
    expect(costs.reduce((s, c) => s + c.costChf, 0)).toBe(650);
    expect(costs.every((c) => c.month === '2026-03')).toBe(true);
  });

  it('excludes rows whose is_work_related flag is NULL (not just true)', async () => {
    // NOTE(bug?): the filter is `is_work_related = false`, so a NULL flag
    // (e.g. a row inserted without the default) silently drops out of spending.
    // The same applies to is_duplicate = NULL.
    await seedCosts();
    const costs = await getPersonalCosts('2026-03-01', '2026-03-31');
    expect(costs.some((c) => c.row.description.startsWith('q '))).toBe(false);
  });

  it('counts account and card fees as spending', async () => {
    await seedAccounts();
    await db.insert(schema.transactions).values([
      tx({ description: 'fee annual', accountId: PERSONAL, date: '2026-03-02', amount: -120, transactionType: 'fee' }),
      tx({ description: 'jointfee monthly', accountId: JOINT, date: '2026-03-03', amount: -10, transactionType: 'fee' }),
    ]);
    expect(byDesc(await getPersonalCosts('2026-03-01', '2026-03-31'))).toEqual({ fee: 120, jointfee: 5 });
  });

  it('attributes spread bills across every covered month, starting at spreadStart or the booking month', async () => {
    await seedCosts();
    const costs = await getPersonalCosts('2026-01-01', '2026-12-31');
    const l = costs.filter((c) => c.row.description.startsWith('l '));
    expect(l.map((c) => [c.month, c.costChf])).toEqual([['2026-02', 150], ['2026-03', 150], ['2026-04', 150]]);
    const m = costs.filter((c) => c.row.description.startsWith('m '));
    expect(m).toHaveLength(12);
    expect(m[0]!.month).toBe('2026-01');
    expect(m[11]!.month).toBe('2026-12');
    expect(m.every((c) => c.costChf === 100)).toBe(true);
    expect(costs.some((c) => c.row.description.startsWith('r '))).toBe(false);
  });

  it('attributes a whole spread month when the range starts mid-month, but non-spread rows by exact date', async () => {
    await seedCosts();
    const costs = await getPersonalCosts('2026-03-20', '2026-03-31');
    expect(byDesc(costs)).toEqual({ l: 150, m: 100, n: 40 });
  });

  it('a spread month is included when dateTo falls inside it', async () => {
    await seedCosts();
    const costs = await getPersonalCosts('2026-04-15', '2026-04-15');
    expect(byDesc(costs)).toEqual({ l: 150, m: 100 });
  });

  it('spreadMonths = 1 behaves like a normal row', async () => {
    await seedAccounts();
    await db.insert(schema.transactions).values(tx({ accountId: PERSONAL, date: '2026-03-05', amount: -90, spreadMonths: 1, spreadStart: '2026-01' }));
    const costs = await getPersonalCosts('2026-03-01', '2026-03-31');
    expect(costs.map((c) => [c.month, c.costChf])).toEqual([['2026-03', 90]]);
  });

  it('a spread bill across a year boundary rolls into the next year', async () => {
    await seedAccounts();
    await db.insert(schema.transactions).values(tx({ accountId: JOINT, date: '2025-12-01', amount: -600, spreadStart: '2025-11', spreadMonths: 3 }));
    const costs = await getPersonalCosts('2025-01-01', '2026-12-31');
    expect(costs.map((c) => [c.month, c.costChf])).toEqual([['2025-11', 100], ['2025-12', 100], ['2026-01', 100]]);
  });
});

describe('getMonthlySummary', () => {
  async function seedSummary() {
    await seedCosts();
    await db.insert(schema.transactions).values([
      // Income on the joint account counts at the account's 50% share, like joint spending.
      tx({ description: 'partner top-up', accountId: JOINT, date: '2026-03-02', amount: 2000, transactionType: 'income' }),
      tx({ description: 'dup income', accountId: PERSONAL, date: '2026-03-03', amount: 999, transactionType: 'income', isDuplicate: true }),
      tx({ description: 'buy ETF', accountId: PERSONAL, date: '2026-03-04', amount: -1000, transactionType: 'investment' }),
      tx({ description: 'sell ETF', accountId: PERSONAL, date: '2026-03-20', amount: 200, transactionType: 'investment' }),
    ]);
  }

  it('sums cash-basis income/investments and personal-view spending', async () => {
    await seedSummary();
    const s = await getMonthlySummary(2026, 3);
    expect(s).toMatchObject({
      year: 2026,
      month: 3,
      totalIncome: 6000, // 5,000 salary + 2,000 joint income × 50%
      totalSpending: 650,
      totalSaved: 5350,
      totalInvested: 800, // bought 1,000, sold 200
      currency: 'CHF',
    });
    expect(s.savingsRate).toBeCloseTo((5350 / 6000) * 100, 10);
  });

  it('reflects changes to a completed month immediately (regression: stale October 2026 cache)', async () => {
    await seedSummary();
    expect((await getMonthlySummary(2026, 3)).totalSpending).toBe(650);
    // A row added or recategorised outside the app (import script, categorize skill) must show up at once.
    await db.insert(schema.transactions).values(tx({ accountId: PERSONAL, date: '2026-03-28', amount: -1000 }));
    expect((await getMonthlySummary(2026, 3)).totalSpending).toBe(1650);
    expect(await db.select().from(schema.monthlySummaries)).toHaveLength(0);
  });

  it('does not cache the current (incomplete) month', async () => {
    await seedAccounts();
    await db.insert(schema.transactions).values(tx({ accountId: PERSONAL, date: '2026-06-02', amount: -10 }));
    expect((await getMonthlySummary(2026, 6)).totalSpending).toBe(10);
    expect(await db.select().from(schema.monthlySummaries)).toHaveLength(0);
    await db.insert(schema.transactions).values(tx({ accountId: PERSONAL, date: '2026-06-03', amount: -5 }));
    expect((await getMonthlySummary(2026, 6)).totalSpending).toBe(15);
  });

  it('savingsRate is 0 when there is no income; December bounds roll into January', async () => {
    await seedAccounts();
    await db.insert(schema.transactions).values([
      tx({ accountId: PERSONAL, date: '2025-12-31', amount: -50 }),
      tx({ accountId: PERSONAL, date: '2026-01-01', amount: -999 }),
    ]);
    expect(await getMonthlySummary(2025, 12)).toEqual({
      year: 2025, month: 12, totalIncome: 0, totalSpending: 50, totalSaved: -50, savingsRate: 0, totalInvested: 0, currency: 'CHF',
    });
  });
});

describe('getMonthlyReconciliation', () => {
  async function seedRecon() {
    await db.insert(schema.accounts).values([
      { id: 1, name: 'Personal', source: 'yuh', currency: 'CHF', currentBalance: 10000, lastUpdated: '2026-06-01' },
      { id: 2, name: 'Euro', source: 'revolut', currency: 'EUR', currentBalance: 2000 },
      { id: 3, name: 'NoBalance', source: 'plasma', currency: 'CHF', currentBalance: null },
      { id: 4, name: 'Idle', source: 'zkb', currency: 'CHF', currentBalance: 500 },
    ]);
    await db.insert(schema.transactions).values([
      tx({ accountId: 1, date: '2026-03-05', amount: -100, category: 'Groceries' }),
      tx({ accountId: 1, date: '2026-03-25', amount: 5000, transactionType: 'income', category: 'Salary' }),
      tx({ accountId: 1, date: '2026-03-10', amount: -50, currency: 'EUR', amountChf: -47, category: 'Travel' }),
      tx({ accountId: 1, date: '2026-03-12', amount: -20, currency: 'USD', amountChf: null, category: null }),
      tx({ accountId: 1, date: '2026-03-18', amount: -60, category: 'Work', isWorkRelated: true }),
      tx({ accountId: 1, date: '2026-03-15', amount: -999, isDuplicate: true }),
      tx({ accountId: 2, date: '2026-03-03', amount: -30, currency: 'EUR', amountChf: -28.5, category: 'Food' }),
      tx({ accountId: 3, date: '2026-03-02', amount: -10, category: 'Misc' }),
      tx({ accountId: null, date: '2026-03-20', amount: -5, category: 'Misc' }),
      // After the month: used to walk the current balance back
      tx({ accountId: 1, date: '2026-04-02', amount: -300 }),
      tx({ accountId: 1, date: '2026-05-01', amount: 1000, transactionType: 'income' }),
      tx({ accountId: 1, date: '2026-04-03', amount: -40, currency: 'EUR', amountChf: -38 }), // other currency → ignored
      tx({ accountId: 1, date: '2026-04-04', amount: -5000, isDuplicate: true }),
      tx({ accountId: 2, date: '2026-04-05', amount: -100, currency: 'EUR', amountChf: -95 }),
    ]);
    await db.insert(schema.importBatches).values([
      { batchId: 'b1', source: 'yuh', fileName: 'a.csv', fileHash: 'h1', createdAt: '2026-03-10T09:00:00.000Z' },
      { batchId: 'b2', source: 'yuh', fileName: 'b.csv', fileHash: 'h2', createdAt: '2026-03-31T23:00:00.000Z' },
      { batchId: 'b3', source: 'yuh', fileName: 'c.csv', fileHash: 'h3', createdAt: '2026-04-01T00:00:00.000Z' },
    ]);
  }

  it('estimates opening/closing balances per account and flags issues', async () => {
    await seedRecon();
    const r = await getMonthlyReconciliation(2026, 3);
    expect(r).toMatchObject({
      year: 2026,
      month: 3,
      transactionCount: 8,
      importBatchCount: 2,
      uncategorizedCount: 1,
      missingChfCount: 1,
      unlinkedTransactionCount: 1,
      workRelatedCount: 1,
    });
    const [personal, euro, noBal, idle] = r.accounts;
    expect(personal).toEqual({
      accountId: 1,
      name: 'Personal',
      source: 'yuh',
      currency: 'CHF',
      currentBalance: 10000,
      lastUpdated: '2026-06-01',
      transactionCount: 5,
      monthNet: 4840, // CHF-denominated rows only: −100 + 5,000 − 60
      monthNetChf: 4773, // all rows via amountChf ?? amount: … − 47 − 20 (USD as CHF)
      estimatedClosingBalance: 9300, // 10,000 − (−300 + 1,000) after-month CHF rows
      estimatedOpeningBalance: 4460,
      latestTransactionDate: '2026-03-25',
      missingChfCount: 1,
      uncategorizedCount: 1,
      status: 'warning',
      notes: ['1 transaction missing CHF conversion', '1 spending transaction uncategorized'],
    });
    expect(euro).toMatchObject({ monthNet: -30, monthNetChf: -28.5, estimatedClosingBalance: 2100, estimatedOpeningBalance: 2130, status: 'ok', notes: [] });
    expect(noBal).toMatchObject({ estimatedClosingBalance: null, estimatedOpeningBalance: null, status: 'needs_attention', notes: ['No current balance saved'] });
    expect(idle).toMatchObject({ transactionCount: 0, estimatedClosingBalance: 500, estimatedOpeningBalance: 500, latestTransactionDate: null, status: 'needs_attention', notes: ['No linked transactions this month'] });

    expect(r.checklist).toEqual([
      { id: 'import', label: 'Import transactions', status: 'done', detail: '8 transactions found for the month', actionUrl: '/import' },
      { id: 'reconcile', label: 'Reconcile accounts', status: 'action', detail: '1 transaction are not linked to an account', actionUrl: '/review' },
      { id: 'categorize', label: 'Categorize spending', status: 'action', detail: '1 spending transaction need a category', actionUrl: '/review' },
      { id: 'currency', label: 'Check currency conversion', status: 'warning', detail: '1 foreign-currency transaction need CHF enrichment', actionUrl: '/review' },
      { id: 'review', label: 'Review monthly report', status: 'warning', detail: '1 work-related transaction excluded from personal spending', actionUrl: '/reports' },
    ]);
  });

  it('an empty month yields action/warning items and per-account needs_attention', async () => {
    await db.insert(schema.accounts).values({ id: 1, name: 'Personal', source: 'yuh', currency: 'CHF', currentBalance: 100 });
    const r = await getMonthlyReconciliation(2026, 2);
    expect(r.transactionCount).toBe(0);
    expect(r.accounts[0]!.status).toBe('needs_attention');
    expect(r.checklist.map((c) => [c.id, c.status])).toEqual([
      ['import', 'action'],
      ['reconcile', 'warning'],
      ['categorize', 'done'],
      ['currency', 'done'],
      ['review', 'warning'],
    ]);
    expect(r.checklist[1]!.detail).toBe('0 of 1 accounts look clean');
  });
});
