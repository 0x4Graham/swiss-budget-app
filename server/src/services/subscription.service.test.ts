/**
 * Characterization tests for subscription.service — recurring-charge
 * detection (category pass + interval pass), stats, breakdowns and
 * price-increase reporting.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const testDir = await vi.hoisted(async () => {
  // addDays() does local-time date arithmetic, so results depend on the TZ.
  // Pin the household's zone so the DST-related expectations are deterministic.
  process.env.TZ = 'Europe/Zurich';
  const { createTempDbDir } = await import('../test-utils/db.js');
  return createTempDbDir('subscription-service-test');
});

import { db, sqlite } from '../db/connection.js';
import * as schema from '../db/schema.js';
import { eq } from 'drizzle-orm';
import {
  detectSubscriptions,
  getAnnualSavingsOpportunities,
  getCategoryBreakdown,
  getMonthlyCostHistory,
  getPriceIncreases,
  getSubscriptionStats,
} from './subscription.service.js';
import { clearAllTables, closeAndRemove, migrateTestDb } from '../test-utils/db.js';

type TxInsert = typeof schema.transactions.$inferInsert;
const tx = (merchant: string, date: string, amount: number, extra: Partial<TxInsert> = {}): TxInsert => ({
  source: 'test',
  description: merchant,
  merchant,
  date,
  amount,
  currency: 'CHF',
  transactionType: 'spending',
  ...extra,
});
const sub = (v: Partial<typeof schema.subscriptions.$inferInsert> & { merchantName: string; frequency: string; currentAmount: number }) => ({
  merchantPattern: v.merchantName.toLowerCase(),
  status: 'active',
  ...v,
});

beforeAll(() => migrateTestDb(db));
beforeEach(() => {
  clearAllTables(sqlite);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-06-15T12:00:00Z'));
});
afterEach(() => vi.useRealTimers());
afterAll(() => closeAndRemove(sqlite, testDir));

const monthly = (merchant: string, dates: string[], amounts: number[] | number, extra: Partial<TxInsert> = {}) =>
  dates.map((d, i) => tx(merchant, d, -(Array.isArray(amounts) ? amounts[i]! : amounts), extra));

async function seedDetection() {
  const subs = { category: 'Subscriptions' };
  await db.insert(schema.transactions).values([
    ...monthly('Netflix SA', ['2026-01-15', '2026-02-15', '2026-03-15', '2026-04-15', '2026-05-15'], 15.9, subs),
    tx('Netflix SA', '2026-05-16', -15.9, { ...subs, isDuplicate: true }),
    ...monthly('Spotify', ['2026-03-01', '2026-04-01', '2026-05-01'], 12.95, subs),
    tx('Spotify', '2026-05-03', 12.95, { ...subs, transactionType: 'refund' }),
    tx('Oura Ring', '2025-12-01', -69, subs),
    ...monthly('Fitness Park AG, Zurich', ['2025-12-01', '2026-01-01', '2026-02-01', '2026-03-01', '2026-04-01', '2026-05-01'], [80, 80, 80, 90, 90, 90], { category: 'Sport' }),
    ...monthly('Cloud Box', ['2025-12-01', '2026-01-01', '2026-02-01', '2026-03-01', '2026-04-01', '2026-05-01'], [10, 10, 10, 15, 15, 15], { category: 'Software' }),
    ...monthly('Bakery', ['2026-03-01', '2026-03-03', '2026-05-20'], 8, { category: 'Food' }),
    ...monthly('Gym Two', ['2026-04-01', '2026-05-01'], 50, { category: 'Sport' }),
  ]);
}

const findSub = async (pattern: string) =>
  db.select().from(schema.subscriptions).where(eq(schema.subscriptions.merchantPattern, pattern)).get();

describe('detectSubscriptions', () => {
  it('detects category-tagged and interval-based recurring charges', async () => {
    await seedDetection();
    expect(await detectSubscriptions()).toEqual({ detected: 5, updated: 0 });
    const patterns = (await db.select().from(schema.subscriptions)).map((s) => s.merchantPattern).sort();
    expect(patterns).toEqual(['cloud box', 'fitness park', 'netflix', 'oura ring', 'spotify']);
  });

  it('pass 1 (Subscriptions category): Netflix — median amount, cadence, confidence', async () => {
    await seedDetection();
    await detectSubscriptions();
    expect(await findSub('netflix')).toMatchObject({
      merchantName: 'Netflix', // "SA" suffix stripped, title-cased
      category: 'Subscriptions',
      subcategory: 'Streaming & Media',
      frequency: 'monthly',
      billingCycle: 'monthly',
      currentAmount: 15.9,
      currency: 'CHF',
      firstSeenDate: '2026-01-15',
      lastSeenDate: '2026-05-15', // the duplicate on 05-16 is ignored
      nextExpectedDate: '2026-06-14',
      status: 'active',
      isConfirmed: false,
      previousAmount: null,
      priceChangeDate: null,
      // recency 31d → 0.656×0.4, count 5/12×0.3, regularity ≈0.959×0.3
      confidence: 0.67,
      matchedTransactionCount: 5,
    });
  });

  it('pass 1 ignores refunds: only charges count towards cadence and next date', async () => {
    await seedDetection();
    await detectSubscriptions();
    expect(await findSub('spotify')).toMatchObject({
      frequency: 'monthly',
      currentAmount: 12.95,
      matchedTransactionCount: 3,
      lastSeenDate: '2026-05-01',
      nextExpectedDate: '2026-06-01',
      confidence: 0.57,
    });
  });

  it('pass 1 accepts a single transaction, assuming a monthly cadence', async () => {
    // NOTE(bug?): a one-off (likely annual) charge is classified 'monthly' with
    // a 30-day next date, then immediately marked 'cancelled' because it is
    // > 60 days old.
    await seedDetection();
    await detectSubscriptions();
    expect(await findSub('oura ring')).toMatchObject({
      frequency: 'monthly',
      currentAmount: 69,
      status: 'cancelled',
      nextExpectedDate: '2025-12-31',
      confidence: 0.18,
      subcategory: 'Health & Fitness',
    });
  });

  it('corrects the billing cycle once a second yearly charge shows the real rhythm', async () => {
    await db.insert(schema.transactions).values(tx('Cloud Vault', '2025-05-20', -120, { category: 'Subscriptions' }));
    await detectSubscriptions();
    expect(await findSub('cloud vault')).toMatchObject({ frequency: 'monthly' });
    await db.insert(schema.transactions).values(tx('Cloud Vault', '2026-05-20', -120, { category: 'Subscriptions' }));
    await detectSubscriptions();
    expect(await findSub('cloud vault')).toMatchObject({ frequency: 'annual', billingCycle: 'annual', status: 'active' });
  });

  it('pass 2: detects a regular charge with < 15% amount spread and records the price change', async () => {
    await seedDetection();
    await detectSubscriptions();
    expect(await findSub('fitness park')).toMatchObject({
      merchantName: 'Fitness Park', // "AG" and ", Zurich" stripped
      category: 'Sport',
      subcategory: 'Other',
      frequency: 'monthly',
      currentAmount: 90, // median of last 3
      previousAmount: 80, // median of the earlier ones
      priceChangeDate: '2026-03-01', // third-from-last date
      nextExpectedDate: '2026-05-31', // avg 30.2 → +30 days
      confidence: 0.64,
      matchedTransactionCount: 6,
    });
  });

  it('pass 2 keeps a merchant whose price stepped up by 50% and records the increase', async () => {
    await seedDetection();
    await detectSubscriptions();
    expect(await findSub('cloud box')).toMatchObject({ currentAmount: 15, previousAmount: 10, priceChangeDate: '2026-03-01', status: 'active' });
  });

  it('pass 2 skips irregular cadence and merchants with fewer than 3 charges', async () => {
    await seedDetection();
    await detectSubscriptions();
    expect(await findSub('bakery')).toBeUndefined();
    expect(await findSub('gym two')).toBeUndefined();
  });

  it('a second run updates existing rows instead of inserting', async () => {
    await seedDetection();
    await detectSubscriptions();
    expect(await detectSubscriptions()).toEqual({ detected: 0, updated: 5 });
    expect(await db.select().from(schema.subscriptions)).toHaveLength(5);
  });

  it('never touches a confirmed subscription with the same pattern', async () => {
    await seedDetection();
    await db.insert(schema.subscriptions).values(sub({ merchantName: 'Netflix', merchantPattern: 'netflix', frequency: 'monthly', currentAmount: 99, isConfirmed: true }));
    expect(await detectSubscriptions()).toEqual({ detected: 4, updated: 0 });
    expect((await findSub('netflix'))!.currentAmount).toBe(99);
  });

  it('ignores transactions older than 24 months', async () => {
    await db.insert(schema.transactions).values(monthly('Old Service', ['2024-03-01', '2024-04-01', '2024-05-01'], 5, { category: 'Subscriptions' }));
    expect(await detectSubscriptions()).toEqual({ detected: 0, updated: 0 });
  });

  it('nextExpectedDate is exact when the interval crosses the DST change', async () => {
    // 2026-03-15 + 30 days spans the Europe/Zurich spring-forward change.
    await db.insert(schema.transactions).values(monthly('Proton AG', ['2026-01-15', '2026-02-15', '2026-03-15'], 9.99, { category: 'Subscriptions' }));
    await detectSubscriptions();
    expect(await findSub('proton')).toMatchObject({ nextExpectedDate: '2026-04-14', subcategory: 'Security & Privacy' });
  });
});

describe('stats, breakdown, increases, savings', () => {
  async function seedSubs() {
    await db.insert(schema.subscriptions).values([
      sub({ merchantName: 'Streamflix', frequency: 'monthly', currentAmount: 20, previousAmount: 15, category: 'Streaming', priceChangeDate: '2026-02-01' }),
      sub({ merchantName: 'DevSuite', frequency: 'annual', currentAmount: 120, previousAmount: 100, category: 'Software' }),
      sub({ merchantName: 'Quarterly Box', frequency: 'quarterly', currentAmount: 30, category: null }),
      sub({ merchantName: 'Gone Service', frequency: 'monthly', currentAmount: 50, previousAmount: 10, status: 'cancelled', category: 'Streaming' }),
      sub({ merchantName: 'Tunes', frequency: 'monthly', currentAmount: 9, previousAmount: 12, category: 'Streaming' }),
    ]);
  }

  it('getSubscriptionStats normalises to monthly and compares with month-to-date spending', async () => {
    await seedSubs();
    await db.insert(schema.transactions).values([
      tx('Shop A', '2026-06-02', -100),
      tx('Shop B', '2026-06-10', -50, { currency: 'EUR', amountChf: -96 }),
      tx('Shop C', '2026-06-11', 50, { transactionType: 'refund' }),
      tx('Shop D', '2026-05-31', -500),
      tx('Shop E', '2026-06-12', -1000, { isDuplicate: true }),
    ]);
    // NOTE(bug?): subscriptionPercentOfSpending divides a full month of recurring
    // cost (49) by *month-to-date* spending (196 by 15 June), so it overstates
    // the share early in the month (and is ∞-ish on the 1st).
    expect(await getSubscriptionStats()).toEqual({
      monthlyRecurring: 49, // 20 + 120/12 + 30/3 + 9 (cancelled excluded)
      activeCount: 4,
      priceCreepTotal: 6.67, // (20−15) + (120−100)/12; decreases ignored
      yoyChangePercent: 8.1, // 588 vs 544 (previousAmount ?? currentAmount)
      subscriptionPercentOfSpending: 25,
      totalMonthlySpending: 196,
    });
  });

  it('getSubscriptionStats with no data returns zeros', async () => {
    expect(await getSubscriptionStats()).toEqual({
      monthlyRecurring: 0, activeCount: 0, priceCreepTotal: 0, yoyChangePercent: 0, subscriptionPercentOfSpending: 0, totalMonthlySpending: 0,
    });
  });

  it('getCategoryBreakdown groups active subs by category (null → Other)', async () => {
    await seedSubs();
    expect(await getCategoryBreakdown()).toEqual([
      { category: 'Streaming', count: 2, monthlyAmount: 29, percent: 59.2 },
      { category: 'Software', count: 1, monthlyAmount: 10, percent: 20.4 },
      { category: 'Other', count: 1, monthlyAmount: 10, percent: 20.4 },
    ]);
  });

  it('getPriceIncreases lists increases on active subscriptions only, sorted by %', async () => {
    await seedSubs();
    expect((await getPriceIncreases()).map((p) => [p.merchantName, p.previousAmount, p.currentAmount, p.changePercent])).toEqual([
      ['Streamflix', 15, 20, 33.3],
      ['DevSuite', 100, 120, 20],
    ]);
  });

  it('getAnnualSavingsOpportunities assumes annual billing costs 10× monthly', async () => {
    await seedSubs();
    const rows = await getAnnualSavingsOpportunities();
    expect(rows.map(({ merchantName, monthlyAmount, annualIfMonthly, estimatedAnnualPrice, potentialSavings }) =>
      [merchantName, monthlyAmount, annualIfMonthly, estimatedAnnualPrice, potentialSavings]).sort()).toEqual([
      ['Streamflix', 20, 240, 200, 40],
      ['Tunes', 9, 108, 90, 18],
    ]);
  });

  it('getMonthlyCostHistory sums matching spending per month within the window', async () => {
    expect(await getMonthlyCostHistory()).toEqual([]);
    await seedSubs();
    await db.insert(schema.transactions).values([
      tx('Streamflix', '2026-04-02', -20),
      tx('Streamflix', '2026-05-02', -20),
      tx('TUNES AG', '2026-05-10', -9, { currency: 'EUR', amountChf: -8.5 }),
      tx('Streamflix', '2025-05-01', -20), // before the 12-month cutoff
      tx('Other Shop', '2026-05-03', -77),
      tx('Streamflix', '2026-05-04', -20, { isDuplicate: true }),
      tx('Gone Service', '2026-05-05', -50), // cancelled sub → not matched
    ]);
    expect(await getMonthlyCostHistory()).toEqual([
      { month: '2026-04', amount: 20 },
      { month: '2026-05', amount: 28.5 },
    ]);
  });
});
