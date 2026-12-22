/**
 * Characterization tests for mortgage.service — monthly interest, amortisation
 * bookings and the 30-year amortisation projection.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const testDir = await vi.hoisted(async () => {
  const { createTempDbDir } = await import('../test-utils/db.js');
  return createTempDbDir('mortgage-service-test');
});

import { db, sqlite } from '../db/connection.js';
import * as schema from '../db/schema.js';
import { eq } from 'drizzle-orm';
import {
  addAmortization,
  createMortgage,
  getAmortizationLog,
  getProjection,
  updateMortgage,
} from './mortgage.service.js';
import { clearAllTables, closeAndRemove, migrateTestDb } from '../test-utils/db.js';

beforeAll(() => migrateTestDb(db));
beforeEach(() => {
  clearAllTables(sqlite);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-06-15T10:00:00Z'));
});
afterEach(() => vi.useRealTimers());
afterAll(() => closeAndRemove(sqlite, testDir));

const tranche = (v: Partial<typeof schema.mortgage.$inferInsert> & { principal: number }) =>
  db.insert(schema.mortgage).values({ interestRate: 0.015, startDate: '2020-01-01', ...v }).returning().then((r) => r[0]!);

describe('createMortgage / updateMortgage', () => {
  it('stores monthlyInterest = principal × rate / 12', async () => {
    const m = await createMortgage({ principal: 600000, interestRate: 0.015, startDate: '2020-01-01', tranche: 1 });
    expect(m!.monthlyInterest).toBe(750);
  });

  it('recomputes monthlyInterest on partial updates from the merged values', async () => {
    const m = await createMortgage({ principal: 600000, interestRate: 0.015, startDate: '2020-01-01' });
    expect((await updateMortgage(m!.id, { interestRate: 0.02 }))!.monthlyInterest).toBe(1000);
    expect((await updateMortgage(m!.id, { principal: 300000 }))!.monthlyInterest).toBe(500);
  });

  it('404s for an unknown tranche', async () => {
    await expect(updateMortgage(999, { principal: 1 })).rejects.toMatchObject({ code: 'NOT_FOUND', statusCode: 404 });
  });
});

describe('addAmortization', () => {
  it("'direct' and 'amortization' reduce principal and recompute monthly interest", async () => {
    const m = await tranche({ principal: 100000, interestRate: 0.012 });
    await addAmortization(m.id, { date: '2026-01-31', amount: 10000, type: 'direct' });
    let row = await db.select().from(schema.mortgage).where(eq(schema.mortgage.id, m.id)).get();
    expect(row).toMatchObject({ principal: 90000, monthlyInterest: 90 });
    await addAmortization(m.id, { date: '2026-02-28', amount: 30000, type: 'amortization' });
    row = await db.select().from(schema.mortgage).where(eq(schema.mortgage.id, m.id)).get();
    expect(row).toMatchObject({ principal: 60000, monthlyInterest: 60 });
  });

  it('other types (e.g. indirect via 3a) are logged but leave principal unchanged', async () => {
    const m = await tranche({ principal: 100000, monthlyInterest: 125 });
    const entry = await addAmortization(m.id, { date: '2026-03-01', amount: 7258, type: 'indirect', notes: '3a' });
    expect(entry).toMatchObject({ mortgageId: m.id, amount: 7258, type: 'indirect', notes: '3a' });
    const row = await db.select().from(schema.mortgage).where(eq(schema.mortgage.id, m.id)).get();
    expect(row).toMatchObject({ principal: 100000, monthlyInterest: 125 });
  });

  it('clamps principal at 0 on overpayment', async () => {
    const m = await tranche({ principal: 5000 });
    await addAmortization(m.id, { date: '2026-03-01', amount: 8000, type: 'direct' });
    const row = await db.select().from(schema.mortgage).where(eq(schema.mortgage.id, m.id)).get();
    expect(row).toMatchObject({ principal: 0, monthlyInterest: 0 });
  });

  it('404s for an unknown tranche and lists the log newest first', async () => {
    await expect(addAmortization(999, { date: '2026-01-01', amount: 1, type: 'direct' })).rejects.toMatchObject({ statusCode: 404 });
    const m = await tranche({ principal: 100000 });
    await addAmortization(m.id, { date: '2026-01-01', amount: 1, type: 'indirect' });
    await addAmortization(m.id, { date: '2026-03-01', amount: 2, type: 'indirect' });
    await addAmortization(m.id, { date: '2026-02-01', amount: 3, type: 'indirect' });
    expect((await getAmortizationLog(m.id)).map((e) => e.amount)).toEqual([2, 3, 1]);
  });
});

describe('getProjection', () => {
  it('returns [] with no tranches', async () => {
    expect(await getProjection()).toEqual([]);
  });

  it('first-mortgage-only: a single row for the current year (nothing amortizable)', async () => {
    await tranche({ tranche: 1, principal: 500000, propertyValue: 1_000_000 });
    expect(await getProjection()).toEqual([{ year: 2026, outstanding: 500000, contribution: 7258, ltv: 50 }]);
  });

  it('with no linked 3a accounts, amortizes tranche 2+ by one ANNUAL_LIMIT per year', async () => {
    await tranche({ tranche: 1, principal: 400000, propertyValue: 1_000_000 });
    await tranche({ tranche: 2, principal: 20000 });
    const rows = await getProjection();
    // Includes the payoff year, when only the first mortgage (400,000) remains.
    expect(rows).toEqual([
      { year: 2026, outstanding: 420000, contribution: 7258, ltv: 42 },
      { year: 2027, outstanding: 412742, contribution: 7258, ltv: 41.2742 },
      { year: 2028, outstanding: 405484, contribution: 7258, ltv: 40.5484 },
      { year: 2029, outstanding: 400000, contribution: 7258, ltv: 40 },
    ]);
  });

  it('contributes one 3a limit per person: own accounts share one, the partner adds another', async () => {
    await tranche({ tranche: 1, principal: 400000, propertyValue: 1_000_000 });
    await tranche({ tranche: 2, principal: 20000 });
    await db.insert(schema.pillar3a).values([
      { provider: 'Mine', linkedToMortgage: true },
      { provider: 'Mine too', linkedToMortgage: true },
      { provider: 'Partner', linkedToMortgage: true, isExcluded: true },
    ]);
    const rows = await getProjection();
    expect(rows.map((r) => [r.year, r.outstanding, r.contribution])).toEqual([
      [2026, 420000, 14516],
      [2027, 405484, 14516],
      [2028, 400000, 14516],
    ]);
  });

  it('treats a null tranche number as tranche 1 (not amortizable)', async () => {
    await tranche({ tranche: null, principal: 300000, propertyValue: 600000 });
    await tranche({ tranche: 3, principal: 7258 });
    const rows = await getProjection();
    expect(rows).toEqual([
      { year: 2026, outstanding: 307258, contribution: 7258, ltv: (307258 / 600000) * 100 },
      { year: 2027, outstanding: 300000, contribution: 7258, ltv: 50 },
    ]);
  });

  it('takes propertyValue from the first tranche that has one; ltv is 0 without it', async () => {
    await tranche({ tranche: 1, principal: 300000 });
    expect((await getProjection())[0]!.ltv).toBe(0);
    await tranche({ tranche: 1, principal: 0, propertyValue: 750000 });
    expect((await getProjection())[0]!.ltv).toBe(40);
  });

  it('caps the projection at 31 rows (current year + 30)', async () => {
    await tranche({ tranche: 1, principal: 0, propertyValue: 2_000_000 });
    await tranche({ tranche: 2, principal: 1_000_000 });
    const rows = await getProjection();
    expect(rows).toHaveLength(31);
    expect(rows[0]!.year).toBe(2026);
    expect(rows[30]).toEqual({ year: 2056, outstanding: 1_000_000 - 30 * 7258, contribution: 7258, ltv: ((1_000_000 - 30 * 7258) / 2_000_000) * 100 });
  });
});
