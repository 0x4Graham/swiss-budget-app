/**
 * Characterization tests for fx.service — pins current behaviour (cache-first
 * lookup, Frankfurter fetch, ZAR-only hardcoded fallback, 2dp rounding).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const testDir = await vi.hoisted(async () => {
  const { createTempDbDir } = await import('../test-utils/db.js');
  return createTempDbDir('fx-service-test');
});

vi.mock('../external/fx-rates.client.js', () => ({
  fetchRate: vi.fn(),
  fetchLatestRates: vi.fn(),
}));

import { db, sqlite } from '../db/connection.js';
import * as schema from '../db/schema.js';
import { fetchRate } from '../external/fx-rates.client.js';
import { convertToChf, getRate } from './fx.service.js';
import { clearAllTables, closeAndRemove, migrateTestDb } from '../test-utils/db.js';

const fetchRateMock = vi.mocked(fetchRate);

beforeAll(() => migrateTestDb(db));
beforeEach(() => {
  clearAllTables(sqlite);
  fetchRateMock.mockReset();
});
afterAll(() => closeAndRemove(sqlite, testDir));

describe('getRate', () => {
  it('returns 1 for same-currency pairs without touching cache or network', async () => {
    expect(await getRate('2026-03-05', 'EUR', 'EUR')).toBe(1);
    expect(fetchRateMock).not.toHaveBeenCalled();
  });

  it('fetches on cache miss, normalises the date to YYYY-MM-DD and caches the rate', async () => {
    fetchRateMock.mockResolvedValueOnce(0.93456);
    expect(await getRate('2026-03-05T14:22:00Z', 'EUR', 'CHF')).toBe(0.93456);
    expect(fetchRateMock).toHaveBeenCalledWith('2026-03-05', 'EUR', 'CHF');
    const cached = await db.select().from(schema.exchangeRates);
    expect(cached).toHaveLength(1);
    expect(cached[0]).toMatchObject({ date: '2026-03-05', baseCurrency: 'EUR', targetCurrency: 'CHF', rate: 0.93456 });
  });

  it('serves a cached rate without calling the API', async () => {
    await db.insert(schema.exchangeRates).values({ date: '2026-03-05', baseCurrency: 'USD', targetCurrency: 'CHF', rate: 0.8 });
    fetchRateMock.mockResolvedValue(999);
    expect(await getRate('2026-03-05', 'USD', 'CHF')).toBe(0.8);
    expect(fetchRateMock).not.toHaveBeenCalled();
  });

  it('cache is keyed by exact date — a neighbouring date is a miss', async () => {
    await db.insert(schema.exchangeRates).values({ date: '2026-03-05', baseCurrency: 'USD', targetCurrency: 'CHF', rate: 0.8 });
    fetchRateMock.mockResolvedValueOnce(0.81);
    expect(await getRate('2026-03-06', 'USD', 'CHF')).toBe(0.81);
    expect(fetchRateMock).toHaveBeenCalledTimes(1);
  });

  it('falls back to the hardcoded ZAR→CHF rate when the API fails, and does not cache it', async () => {
    fetchRateMock.mockRejectedValue(new Error('network down'));
    expect(await getRate('2026-03-05', 'ZAR', 'CHF')).toBe(0.04822);
    expect(await db.select().from(schema.exchangeRates)).toHaveLength(0);
    // Not cached, so the next call hits the API again.
    await getRate('2026-03-05', 'ZAR', 'CHF');
    expect(fetchRateMock).toHaveBeenCalledTimes(2);
  });

  it('ZAR fallback only applies when the target is CHF', async () => {
    fetchRateMock.mockRejectedValue(new Error('network down'));
    await expect(getRate('2026-03-05', 'ZAR', 'EUR')).rejects.toThrow('FX rate unavailable for ZAR -> EUR on 2026-03-05');
  });

  it('throws for any other currency when the API fails', async () => {
    fetchRateMock.mockRejectedValue(new Error('network down'));
    await expect(getRate('2026-03-05T10:00:00Z', 'USD', 'CHF')).rejects.toThrow(
      'FX rate unavailable for USD -> CHF on 2026-03-05',
    );
  });
});

describe('convertToChf', () => {
  it('returns CHF amounts unchanged (no rounding, no lookup)', async () => {
    expect(await convertToChf(12.3456, 'CHF', '2026-03-05')).toBe(12.3456);
    expect(fetchRateMock).not.toHaveBeenCalled();
  });

  it('multiplies by the rate and rounds to 2 decimals', async () => {
    fetchRateMock.mockResolvedValueOnce(0.93456);
    expect(await convertToChf(100, 'EUR', '2026-03-05')).toBe(93.46);
  });

  it('rounds half-cents with Math.round (asymmetric for negatives)', async () => {
    await db.insert(schema.exchangeRates).values({ date: '2026-03-05', baseCurrency: 'XXX', targetCurrency: 'CHF', rate: 1 });
    expect(await convertToChf(12.345, 'XXX', '2026-03-05')).toBe(12.35);
    expect(await convertToChf(-12.345, 'XXX', '2026-03-05')).toBe(-12.34);
  });

  it('uses the ZAR fallback rate when the API is down', async () => {
    fetchRateMock.mockRejectedValue(new Error('network down'));
    expect(await convertToChf(1000, 'ZAR', '2026-03-05')).toBe(48.22);
  });

  it('propagates the error for unknown currencies when the API is down', async () => {
    fetchRateMock.mockRejectedValue(new Error('network down'));
    await expect(convertToChf(100, 'GBP', '2026-03-05')).rejects.toThrow('FX rate unavailable');
  });

  it('a zero amount still triggers a rate lookup (no short-circuit)', async () => {
    fetchRateMock.mockResolvedValueOnce(0.95);
    expect(await convertToChf(0, 'EUR', '2026-03-05')).toBe(0);
    expect(fetchRateMock).toHaveBeenCalledTimes(1);
  });
});

describe('getRate when the API is down', () => {
  it('uses the most recent stored rate on or before the date, without caching it', async () => {
    await db.insert(schema.exchangeRates).values([
      { date: '2026-03-01', baseCurrency: 'USD', targetCurrency: 'CHF', rate: 0.88 },
      { date: '2026-03-03', baseCurrency: 'USD', targetCurrency: 'CHF', rate: 0.89 },
      { date: '2026-03-09', baseCurrency: 'USD', targetCurrency: 'CHF', rate: 0.95 },
    ]);
    fetchRateMock.mockRejectedValue(new Error('down'));
    expect(await getRate('2026-03-05', 'USD', 'CHF')).toBe(0.89);
    expect(await db.select().from(schema.exchangeRates)).toHaveLength(3);
  });

  it('falls back to a later stored rate when none precedes the date', async () => {
    await db.insert(schema.exchangeRates).values({ date: '2026-04-01', baseCurrency: 'GBP', targetCurrency: 'CHF', rate: 1.12 });
    fetchRateMock.mockRejectedValue(new Error('down'));
    expect(await convertToChf(500, 'GBP', '2026-03-05')).toBe(560);
  });
});
