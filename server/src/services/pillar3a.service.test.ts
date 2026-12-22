/**
 * Characterization tests for pillar3a.service — running contribution totals,
 * the per-year annual limit and linked-account lookup.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const testDir = await vi.hoisted(async () => {
  const { createTempDbDir } = await import('../test-utils/db.js');
  return createTempDbDir('pillar3a-service-test');
});

import { db, sqlite } from '../db/connection.js';
import * as schema from '../db/schema.js';
import {
  ANNUAL_LIMIT,
  ANNUAL_LIMIT_2025,
  ANNUAL_LIMIT_2026,
  addContribution,
  annualLimitFor,
  getAccounts,
  createAccount,
  deleteAccount,
  getAnnualLimit,
  getContributions,
  getLinkedAccounts,
  updateAccount,
} from './pillar3a.service.js';
import { clearAllTables, closeAndRemove, migrateTestDb } from '../test-utils/db.js';

beforeAll(() => migrateTestDb(db));
beforeEach(() => {
  clearAllTables(sqlite);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-06-15T10:00:00Z'));
});
afterEach(() => vi.useRealTimers());
afterAll(() => closeAndRemove(sqlite, testDir));

describe('annual limit constants', () => {
  it('ANNUAL_LIMIT is the 2026 constant', () => {
    expect(ANNUAL_LIMIT).toBe(7258);
    expect(ANNUAL_LIMIT_2026).toBe(7258);
  });

  it('uses the published limit per year: 7,056 for 2023–24, 7,258 from 2025', () => {
    expect(ANNUAL_LIMIT_2025).toBe(7258);
    expect(annualLimitFor(2024)).toEqual({ limit: 7056, estimated: false });
    expect(annualLimitFor(2025)).toEqual({ limit: 7258, estimated: false });
  });

  it('getAnnualLimit reports the current calendar year', async () => {
    expect(await getAnnualLimit()).toEqual({ year: 2026, limit: 7258, estimated: false });
  });

  it('rolls over to a new year, reusing the last published limit as an estimate', async () => {
    vi.setSystemTime(new Date('2027-03-01T10:00:00Z'));
    expect(await getAnnualLimit()).toEqual({ year: 2027, limit: 7258, estimated: true });
  });
});

describe('createAccount / updateAccount', () => {
  it('defaults balance and contribution totals to 0 and stamps lastUpdated with today (UTC)', async () => {
    const acct = await createAccount({ provider: 'Frankly' });
    expect(acct).toMatchObject({
      provider: 'Frankly',
      currentBalance: 0,
      annualContribution: 0,
      ytdContribution: 0,
      linkedToMortgage: false,
      lastUpdated: '2026-06-15',
      isExcluded: false,
    });
  });

  it('infers linkedToMortgage from linkedMortgageId when not given explicitly', async () => {
    const [m] = await db.insert(schema.mortgage).values({ principal: 100000, interestRate: 0.015, startDate: '2020-01-01' }).returning();
    const acct = await createAccount({ provider: 'VIAC', linkedMortgageId: m!.id });
    expect(acct!.linkedToMortgage).toBe(true);
    const explicit = await createAccount({ provider: 'VIAC', linkedMortgageId: m!.id, linkedToMortgage: false });
    expect(explicit!.linkedToMortgage).toBe(false);
  });

  it('updateAccount refreshes lastUpdated and 404s for unknown ids', async () => {
    const acct = await createAccount({ provider: 'Frankly', currentBalance: 100 });
    vi.setSystemTime(new Date('2026-07-01T10:00:00Z'));
    const updated = await updateAccount(acct!.id, { currentBalance: 250 });
    expect(updated).toMatchObject({ currentBalance: 250, lastUpdated: '2026-07-01' });
    await expect(updateAccount(9999, { currentBalance: 1 })).rejects.toMatchObject({ code: 'NOT_FOUND', statusCode: 404 });
  });
});

describe('addContribution', () => {
  it('adds the amount to ytd, annual and balance and logs a contribution row', async () => {
    const acct = await createAccount({ provider: 'Frankly', currentBalance: 10000 });
    const after = await addContribution(acct!.id, { amount: 3000, notes: 'Q1' });
    expect(after).toMatchObject({ currentBalance: 13000, ytdContribution: 3000, annualContribution: 3000, lastUpdated: '2026-06-15' });
    const rows = await getContributions(acct!.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ amount: 3000, date: '2026-06-15', notes: 'Q1' });
  });

  it('records a contribution over the yearly limit but returns a warning', async () => {
    const acct = await createAccount({ provider: 'Frankly' });
    const first = await addContribution(acct!.id, { amount: 5000, date: '2026-02-01' });
    expect(first).not.toHaveProperty('limitWarning');
    const after = await addContribution(acct!.id, { amount: 3000, date: '2026-05-01' });
    expect(after!.ytdContribution).toBe(8000);
    expect((after as { limitWarning?: string }).limitWarning).toMatch(/8000\.00.*7258/);
  });

  it('the limit is per person: partner (excluded) accounts do not count towards it', async () => {
    const mine = await createAccount({ provider: 'Frankly' });
    const partner = await createAccount({ provider: 'Frankly' });
    sqlite.prepare('update pillar_3a set is_excluded = 1 where id = ?').run(partner!.id);
    await addContribution(partner!.id, { amount: 7258, date: '2026-02-01' });
    expect(await addContribution(mine!.id, { amount: 7258, date: '2026-02-01' })).not.toHaveProperty('limitWarning');
  });

  it('YTD counts only the current calendar year and resets on 1 January', async () => {
    const acct = await createAccount({ provider: 'Frankly' });
    await addContribution(acct!.id, { amount: 7000, date: '2025-12-20' });
    const after = await addContribution(acct!.id, { amount: 500, date: '2026-01-05' });
    expect(after).toMatchObject({ ytdContribution: 500, annualContribution: 500, currentBalance: 7500 });
    vi.setSystemTime(new Date('2027-01-02T10:00:00Z'));
    expect((await getAccounts()).find((a) => a.id === acct!.id)!.ytdContribution).toBe(0);
  });

  it('getContributions lists newest first', async () => {
    const acct = await createAccount({ provider: 'Frankly' });
    await addContribution(acct!.id, { amount: 1, date: '2026-01-10' });
    await addContribution(acct!.id, { amount: 2, date: '2026-03-10' });
    await addContribution(acct!.id, { amount: 3, date: '2026-02-10' });
    expect((await getContributions(acct!.id)).map((c) => c.amount)).toEqual([2, 3, 1]);
  });

  it('404s for an unknown account', async () => {
    await expect(addContribution(4242, { amount: 1 })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('deleteAccount', () => {
  it('removes the account together with its contributions', async () => {
    const acct = await createAccount({ provider: 'Frankly' });
    await addContribution(acct!.id, { amount: 100 });
    expect(await deleteAccount(acct!.id)).toEqual({ success: true });
    expect(await db.select().from(schema.pillar3a)).toHaveLength(0);
    expect(await db.select().from(schema.pillar3aContributions)).toHaveLength(0);
    await expect(deleteAccount(acct!.id)).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('getLinkedAccounts', () => {
  it('returns every account flagged linkedToMortgage, including excluded (partner) accounts', async () => {
    await db.insert(schema.pillar3a).values([
      { provider: 'Mine', linkedToMortgage: true },
      { provider: 'Partner', linkedToMortgage: true, isExcluded: true },
      { provider: 'Unlinked', linkedToMortgage: false },
    ]);
    expect((await getLinkedAccounts()).map((a) => a.provider).sort()).toEqual(['Mine', 'Partner']);
  });
});
