/** The month brief: one headline, a few moves that matter in francs, and what needs a decision. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const testDir = await vi.hoisted(async () => {
  const { createTempDbDir } = await import('../test-utils/db.js');
  return createTempDbDir('insights-service-test');
});

vi.mock('../external/fx-rates.client.js', () => ({ fetchRate: vi.fn(async () => 1), fetchLatestRates: vi.fn() }));

import { db, sqlite } from '../db/connection.js';
import * as schema from '../db/schema.js';
import { getMonthBrief } from './insights.service.js';
import { createBudget } from './budget.service.js';
import { clearAllTables, closeAndRemove, migrateTestDb } from '../test-utils/db.js';

type TxInsert = typeof schema.transactions.$inferInsert;
const tx = (date: string, amount: number, category: string | null, over: Partial<TxInsert> = {}): TxInsert => ({
  source: 'test',
  description: `${category} ${date}`,
  merchant: category,
  currency: 'CHF',
  amountChf: amount,
  transactionType: amount > 0 ? 'income' : 'spending',
  date,
  amount,
  category,
  ...over,
});

/** A plain month: 9,000 in, 4,000 of groceries in eight payments, 450 insurance. */
const usualMonth = (m: string): TxInsert[] => [
  tx(`${m}-25`, 9000, 'Salary'),
  ...Array.from({ length: 8 }, (_, i) => tx(`${m}-${String(2 + i * 3).padStart(2, '0')}`, -500, 'Groceries')),
  tx(`${m}-01`, -450, 'Insurance'),
];
const HISTORY = ['2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05'];
const JULY_10 = new Date(2026, 6, 10, 9);

beforeAll(() => migrateTestDb(db));
beforeEach(async () => {
  clearAllTables(sqlite);
  await db.insert(schema.transactions).values(HISTORY.flatMap(usualMonth));
});
afterAll(() => closeAndRemove(sqlite, testDir));

describe('getMonthBrief — a completed month', () => {
  it('says only the headline when the month was a usual one', async () => {
    await db.insert(schema.transactions).values(usualMonth('2026-06'));
    expect(await getMonthBrief(2026, 6, JULY_10)).toMatchObject({
      phase: 'past',
      headline: "June: saved CHF 4'550 (51% of income).",
      context: 'In line with your usual month.',
      tone: 'neutral',
      movers: [],
      attention: [],
    });
  });

  it('names the category that moved the month and the payments behind it', async () => {
    await db.insert(schema.transactions).values([
      ...usualMonth('2026-06'),
      tx('2026-06-06', -1200, 'Transport', { merchant: 'Tyre Shop, Example Street 1, 8000 Zurich, CH' }),
      tx('2026-06-09', -80, 'Transport', { merchant: 'Taxi' }),
      tx('2026-06-10', -10, 'Transport', { merchant: 'Bus' }),
    ]);
    const brief = await getMonthBrief(2026, 6, JULY_10);
    expect(brief.context).toBe("About CHF 1'290 worse than your usual month.");
    expect(brief.tone).toBe('warning');
    expect(brief.movers).toEqual([
      expect.objectContaining({ category: 'Transport', spent: 1290, typical: 0, delta: 1290, drivers: "Tyre Shop CHF 1'200, Taxi CHF 80" }),
    ]);
    expect(brief.movers[0]!.link.path).toBe('/transactions?category=Transport&dateFrom=2026-06-01&dateTo=2026-06-30');
  });

  it('ignores moves that are small in francs or small against the category', async () => {
    await db.insert(schema.transactions).values([
      ...usualMonth('2026-06'),
      tx('2026-06-20', -120, 'Coffee'), // under CHF 150
      tx('2026-06-21', -400, 'Groceries'), // +400 on 4,000 is only 10%
    ]);
    expect((await getMonthBrief(2026, 6, JULY_10)).movers).toEqual([]);
  });

  it('shows at most three moves, biggest first, and only one of them a decrease', async () => {
    await db.insert(schema.transactions).values([
      tx('2026-06-25', 9000, 'Salary'),
      // Groceries and Insurance both absent → two decreases (−4,000 and −450); only the larger is kept.
      tx('2026-06-03', -900, 'Travel'),
      tx('2026-06-04', -600, 'Shopping'),
      tx('2026-06-05', -300, 'Dining Out'),
      tx('2026-06-06', -200, 'Entertainment'),
    ]);
    const { movers } = await getMonthBrief(2026, 6, JULY_10);
    expect(movers.map((m) => [m.category, m.delta])).toEqual([
      ['Groceries', -4000],
      ['Travel', 900],
      ['Shopping', 600],
    ]);
    expect(movers[0]!.drivers).toBe('');
  });

  it('reports a month that spent more than came in', async () => {
    await db.insert(schema.transactions).values([tx('2026-06-25', 3000, 'Salary'), tx('2026-06-03', -5000, 'Travel')]);
    const brief = await getMonthBrief(2026, 6, JULY_10);
    expect(brief.headline).toBe("June: spent CHF 2'000 more than came in.");
    expect(brief.tone).toBe('warning');
  });

  it('treats spending without income as a missing statement', async () => {
    await db.insert(schema.transactions).values([tx('2026-06-03', -700, 'Travel')]);
    const brief = await getMonthBrief(2026, 6, JULY_10);
    expect(brief.headline).toBe('June: CHF 700 spent.');
    expect(brief.context).toBeNull();
    expect(brief.attention[0]!.text).toMatch(/No income is imported/);
  });

  it('flags blown budgets and sizeable uncategorised spending, capped at three lines', async () => {
    for (const c of ['Groceries', 'Insurance', 'Travel']) await createBudget(c, 100);
    await db.insert(schema.transactions).values([
      ...usualMonth('2026-06'),
      tx('2026-06-03', -300, 'Travel'),
      tx('2026-06-04', -250, null, { merchant: 'Unknown Shop' }),
    ]);
    const { attention } = await getMonthBrief(2026, 6, JULY_10);
    expect(attention).toHaveLength(3);
    expect(attention[0]).toEqual({ text: "Groceries is CHF 3'900 over its CHF 100 budget.", link: { path: '/budget', label: 'Open budget' } });
    expect(attention[2]!.text).toBe('1 more budgets are over.');
  });

  it('does not flag a few francs of uncategorised spending', async () => {
    await db.insert(schema.transactions).values([...usualMonth('2026-06'), tx('2026-06-04', -40, null)]);
    expect((await getMonthBrief(2026, 6, JULY_10)).attention).toEqual([]);
  });
});

describe('getMonthBrief — other phases', () => {
  it('reports progress, not comparisons, for the month in progress', async () => {
    await db.insert(schema.transactions).values([tx('2026-07-01', -450, 'Insurance')]);
    const brief = await getMonthBrief(2026, 7, new Date(2026, 6, 1, 9));
    expect(brief).toMatchObject({ phase: 'current', headline: 'Day 1 of 31: CHF 450 spent so far.', movers: [], tone: 'neutral' });
    expect(brief.context).toMatch(/^On course for about CHF 4'4\d\d; a usual month is CHF 4'450\.$/);
  });

  it('warns during the month when a budget is heading over', async () => {
    await createBudget('Groceries', 4200);
    await db.insert(schema.transactions).values(
      Array.from({ length: 6 }, (_, i) => tx(`2026-07-0${i + 1}`, -500, 'Groceries')),
    );
    const brief = await getMonthBrief(2026, 7, JULY_10);
    expect(brief.tone).toBe('warning');
    expect(brief.attention[0]!.text).toMatch(/^Groceries is on pace for CHF .* against a CHF 4'200 budget\.$/);
  });

  it('has nothing to say about a month that has not started', async () => {
    expect(await getMonthBrief(2026, 9, JULY_10)).toMatchObject({ phase: 'future', headline: 'September has not started.', movers: [], attention: [] });
  });
});
