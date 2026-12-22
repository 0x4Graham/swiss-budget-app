/**
 * Budget plan: limits measured against the personal view of spending (the same one the
 * monthly summary uses), with pace, projection and suggested limits.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const testDir = await vi.hoisted(async () => {
  const { createTempDbDir } = await import('../test-utils/db.js');
  return createTempDbDir('budget-service-test');
});

vi.mock('../external/fx-rates.client.js', () => ({
  fetchRate: vi.fn(async () => 1),
  fetchLatestRates: vi.fn(),
}));

import { db, sqlite } from '../db/connection.js';
import * as schema from '../db/schema.js';
import { createBudget, getBudgetPlan, getBudgetStatus, tidyLimit } from './budget.service.js';
import { getMonthlySummary } from './monthly.service.js';
import { clearAllTables, closeAndRemove, migrateTestDb } from '../test-utils/db.js';

type TxInsert = typeof schema.transactions.$inferInsert;
const tx = (v: Partial<TxInsert> & Pick<TxInsert, 'date' | 'amount' | 'category'>): TxInsert => ({
  source: 'test',
  description: `${v.category} ${v.date}`,
  currency: 'CHF',
  transactionType: 'spending',
  accountId: 1,
  ...v,
});

/** `count` equal payments spread through a month. */
const monthOf = (month: string, category: string, total: number, count: number): TxInsert[] =>
  Array.from({ length: count }, (_, i) =>
    tx({ date: `${month}-${String(2 + i * 3).padStart(2, '0')}`, amount: -total / count, category }),
  );

const TODAY = new Date(2026, 5, 10, 12); // 10 June 2026, local time
const HISTORY = ['2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05'];

beforeAll(() => migrateTestDb(db));
beforeEach(async () => {
  clearAllTables(sqlite);
  await db.insert(schema.accounts).values([
    { id: 1, name: 'Personal', source: 'yuh', currency: 'CHF' },
    { id: 2, name: 'Household', source: 'zkb-joint', currency: 'CHF', isJoint: true, personalShare: 0.5 },
  ]);
});
afterAll(() => closeAndRemove(sqlite, testDir));

const find = (plan: Awaited<ReturnType<typeof getBudgetPlan>>, category: string) =>
  plan.categories.find((c) => c.category === category)!;

describe('tidyLimit', () => {
  it('rounds up to a figure a person would pick', () => {
    expect(tidyLimit(9.65)).toBe(10);
    expect(tidyLimit(422.22)).toBe(425);
    expect(tidyLimit(862.51)).toBe(900);
    expect(tidyLimit(2016)).toBe(2100);
    expect(tidyLimit(0)).toBe(0);
  });
});

describe('getBudgetPlan', () => {
  it('counts spending the way the monthly summary does: joint share, refunds, spreads, no work rows', async () => {
    await createBudget('Groceries', 600);
    await db.insert(schema.transactions).values([
      tx({ date: '2026-06-02', amount: -100, category: 'Groceries' }),
      tx({ date: '2026-06-03', amount: -200, category: 'Groceries', accountId: 2 }), // joint → 100
      tx({ date: '2026-06-04', amount: 30, category: 'Groceries', transactionType: 'refund' }), // → −30
      tx({ date: '2026-06-05', amount: -80, category: 'Groceries', isWorkRelated: true }), // excluded
      tx({ date: '2026-06-06', amount: -300, category: 'Insurance', spreadMonths: 3, spreadStart: '2026-06' }), // → 100
      tx({ date: '2026-06-07', amount: -40, category: 'Dining Out', personalShare: 0.5 }), // → 20
    ]);
    const plan = await getBudgetPlan(2026, 6, TODAY);
    expect(find(plan, 'Groceries').spent).toBe(170);
    expect(find(plan, 'Insurance').spent).toBe(100);
    expect(find(plan, 'Dining Out').spent).toBe(20);
    expect(plan.totals.spent).toBe((await getMonthlySummary(2026, 6)).totalSpending);
    expect(plan.totals).toMatchObject({ budgeted: 600, spentBudgeted: 170, spentUnbudgeted: 120, remaining: 430 });
  });

  it('describes where the month stands', async () => {
    expect(await getBudgetPlan(2026, 6, TODAY)).toMatchObject({ phase: 'current', daysInMonth: 30, daysElapsed: 10 });
    expect(await getBudgetPlan(2026, 5, TODAY)).toMatchObject({ phase: 'past', daysElapsed: 31 });
    expect(await getBudgetPlan(2026, 7, TODAY)).toMatchObject({ phase: 'future', daysElapsed: 0 });
  });

  it('reports typical spend as the six-month median and suggests a tidy limit', async () => {
    const totals = [400, 420, 380, 900, 410, 430];
    await db.insert(schema.transactions).values(HISTORY.flatMap((m, i) => monthOf(m, 'Groceries', totals[i]!, 8)));
    const groceries = find(await getBudgetPlan(2026, 6, TODAY), 'Groceries');
    expect(groceries.history).toEqual(totals);
    expect(groceries.typical).toBe(415); // one 900 month does not move it
    expect(groceries.suggestedLimit).toBe(425);
    expect(groceries.kind).toBe('flex');
    expect(groceries.status).toBe('unbudgeted');
  });

  it('warns on a flex category that is running ahead of its limit', async () => {
    await createBudget('Dining Out', 500);
    await db.insert(schema.transactions).values([
      ...HISTORY.flatMap((m) => monthOf(m, 'Dining Out', 450, 9)),
      ...Array.from({ length: 5 }, (_, i) => tx({ date: `2026-06-0${i + 2}`, amount: -70, category: 'Dining Out' })),
    ]);
    const dining = find(await getBudgetPlan(2026, 6, TODAY), 'Dining Out');
    // 350 in 10 days extrapolates to 1050; a normal month is 450. A third of the way in,
    // the pace view carries (1/3)^1.5 ≈ 19% of the estimate.
    expect(dining.spent).toBe(350);
    expect(dining.projected).toBeCloseTo(565.47, 1);
    expect(dining.status).toBe('watch');
  });

  it('does not treat a bill paid on the 1st as overspending pace', async () => {
    await createBudget('Insurance', 460);
    await db.insert(schema.transactions).values([
      ...HISTORY.map((m) => tx({ date: `${m}-01`, amount: -450, category: 'Insurance' })),
      tx({ date: '2026-06-01', amount: -450, category: 'Insurance' }),
    ]);
    const insurance = find(await getBudgetPlan(2026, 6, new Date(2026, 5, 1, 12)), 'Insurance');
    expect(insurance.kind).toBe('bill');
    expect(insurance.projected).toBe(450);
    expect(insurance.status).toBe('ok');
  });

  it('does not extrapolate one large early payment in a day-to-day category', async () => {
    await db.insert(schema.transactions).values([
      ...HISTORY.flatMap((m) => monthOf(m, 'Insurance', 800, 5)),
      tx({ date: '2026-06-01', amount: -450, category: 'Insurance' }),
    ]);
    const insurance = find(await getBudgetPlan(2026, 6, new Date(2026, 5, 1, 12)), 'Insurance');
    expect(insurance.kind).toBe('flex');
    expect(insurance.projected).toBeGreaterThanOrEqual(800);
    expect(insurance.projected).toBeLessThan(900);
  });

  it('expects a bill that has not landed yet', async () => {
    await db.insert(schema.transactions).values(HISTORY.map((m) => tx({ date: `${m}-25`, amount: -1800, category: 'Taxes' })));
    const taxes = find(await getBudgetPlan(2026, 6, TODAY), 'Taxes');
    expect(taxes.spent).toBe(0);
    expect(taxes.projected).toBe(1800);
  });

  it('marks a blown budget as over and keeps it out of what is left', async () => {
    await createBudget('Shopping', 100);
    await createBudget('Groceries', 400);
    await db.insert(schema.transactions).values([tx({ date: '2026-06-03', amount: -250, category: 'Shopping' })]);
    const plan = await getBudgetPlan(2026, 6, TODAY);
    expect(find(plan, 'Shopping')).toMatchObject({ status: 'over', remaining: -150, percentUsed: 250 });
    expect(plan.totals.remaining).toBe(400);
    expect(plan.categories[0]!.category).toBe('Shopping'); // worst first
  });

  it('spreads what is left in flex budgets over the days remaining, today included', async () => {
    await createBudget('Groceries', 630);
    await db.insert(schema.transactions).values(HISTORY.flatMap((m) => monthOf(m, 'Groceries', 600, 8)));
    const plan = await getBudgetPlan(2026, 6, TODAY);
    expect(plan.totals.flexPerDay).toBe(30); // 630 over 21 days (10th–30th)
    expect((await getBudgetPlan(2026, 5, TODAY)).totals.flexPerDay).toBeNull();
  });

  it('puts uncategorised spending in its own line rather than losing it', async () => {
    await db.insert(schema.transactions).values([tx({ date: '2026-06-03', amount: -75, category: null })]);
    expect(find(await getBudgetPlan(2026, 6, TODAY), 'Uncategorized')).toMatchObject({ spent: 75, suggestedLimit: null });
  });
});

describe('getBudgetStatus', () => {
  it('returns budgeted categories only, on the personal view', async () => {
    await createBudget('Groceries', 600);
    await db.insert(schema.transactions).values([
      tx({ date: '2026-05-03', amount: -200, category: 'Groceries', accountId: 2 }),
      tx({ date: '2026-05-04', amount: -50, category: 'Shopping' }),
    ]);
    expect(await getBudgetStatus(2026, 5)).toEqual([
      expect.objectContaining({ category: 'Groceries', limit: 600, spent: 100, remaining: 500 }),
    ]);
  });
});
