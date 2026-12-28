import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const testDir = await vi.hoisted(async () => {
  const { createTempDbDir } = await import('../test-utils/db.js');
  return createTempDbDir('saxo-service-test');
});
vi.mock('../external/saxo.client.js', () => ({
  loadSaxoConfig: () => ({ environment: 'live' }),
  saxoClient: { get: vi.fn() },
}));
vi.mock('./fx.service.js', () => ({ convertToChf: vi.fn(), getRate: vi.fn(async () => 1) }));
vi.mock('../external/yahoo.client.js', () => ({ yahooClient: { getQuote: vi.fn() } }));

import { db, sqlite } from '../db/connection.js';
import * as schema from '../db/schema.js';
import { saxoClient } from '../external/saxo.client.js';
import { yahooClient } from '../external/yahoo.client.js';
import { clearAllTables, closeAndRemove, migrateTestDb } from '../test-utils/db.js';
import { convertToChf } from './fx.service.js';
import { syncSaxoPortfolio } from './saxo.service.js';
import { emptySnapshotRow } from './current-holdings.js';
import { getHoldings, refreshPrices } from './investment.service.js';

const date = '2026-05-31';
const positions = { Data: [{
  NetPositionBase: { Amount: 2 },
  NetPositionView: { MarketValue: 100 },
  DisplayAndFormat: { Symbol: 'ABC', Currency: 'USD' },
}] };
const accounts = { Data: [{ AccountKey: 'fixture', ClientKey: 'fixture', Currency: 'CHF' }] };
const get = vi.mocked(saxoClient.get);
const stored = () => ({
  holdings: db.select().from(schema.holdings).all(),
  accounts: db.select().from(schema.accounts).all(),
});

beforeAll(() => migrateTestDb(db));
beforeEach(() => {
  clearAllTables(sqlite);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${date}T12:00:00Z`));
  vi.resetAllMocks();
  vi.mocked(convertToChf).mockResolvedValue(80);
  db.insert(schema.holdings).values({ securityName: 'Saxo Old', snapshotDate: date, currency: 'CHF' }).run();
  db.insert(schema.accounts).values({ name: 'Saxo CHF', source: 'saxo', currency: 'CHF', currentBalance: 25 }).run();
});
afterEach(() => vi.useRealTimers());
afterAll(() => closeAndRemove(sqlite, testDir));

describe('syncSaxoPortfolio', () => {
  it('prices a newly synced Swiss ETF without an ISIN and uses the net position average cost', async () => {
    get.mockResolvedValueOnce({ Data: [{
      NetPositionBase: { Amount: 2, Uic: 42, AssetType: 'Etf', OpenPrice: 1 },
      NetPositionView: { MarketValue: 80, CurrentPrice: 40, AverageOpenPrice: 35 },
      DisplayAndFormat: { Symbol: 'EXMP:xswx', Description: 'Example fund', Currency: 'CHF' },
    }] }).mockResolvedValueOnce({ Data: [] });
    await syncSaxoPortfolio();
    expect(await getHoldings()).toMatchObject([{
      securityName: 'Saxo Example fund', isin: null, marketPrice: 40, averagePrice: 35, valuationChf: 80, livePrice: null,
    }]);
    vi.mocked(yahooClient.getQuote).mockResolvedValue({
      currentPrice: 42, currency: 'CHF', previousClose: 40, dayHigh: 43, dayLow: 40, dayOpen: 40, changePercent: 5,
    });
    expect(await refreshPrices()).toEqual({ refreshed: 1, errors: [] });
    expect(yahooClient.getQuote).toHaveBeenCalledWith('EXMP.SW');
    expect(await getHoldings()).toMatchObject([{
      isin: null, ticker: 'EXMP.SW', livePrice: 42, livePriceCurrency: 'CHF', unrealizedPnl: 14, valuationChf: 80,
    }]);
    expect(db.select().from(schema.isinTickerMap).all()).toEqual([]);
  });

  it('ignores malformed average prices and never uses an assumed currency for an exchange quote', async () => {
    get.mockResolvedValueOnce({ Data: [{
      NetPositionBase: { Amount: 2, AssetType: 'Stock', OpenPrice: 1 },
      NetPositionView: { CurrentPrice: 100, AverageOpenPrice: 'invalid' },
      DisplayAndFormat: { Symbol: 'EXMP:xnas' },
    }] }).mockResolvedValueOnce({ Data: [] });
    await syncSaxoPortfolio();
    expect(await getHoldings()).toMatchObject([{ averagePrice: null, ticker: null, marketPrice: 100 }]);
  });

  it('prepares valuations before replacing the same-day positions and cash', async () => {
    const before = stored();
    get.mockResolvedValueOnce(positions).mockResolvedValueOnce(accounts).mockResolvedValueOnce({ CashBalance: 35 });
    let duringConversion;
    vi.mocked(convertToChf).mockImplementationOnce(async () => {
      duringConversion = { inTransaction: sqlite.inTransaction, snapshot: stored() };
      return 80;
    });
    expect(await syncSaxoPortfolio()).toMatchObject({ positions: 1, totalValueChf: 80, accountsUpdated: 1 });
    expect(duringConversion).toEqual({ inTransaction: false, snapshot: before });
    expect(stored()).toMatchObject({
      holdings: [{ securityName: 'Saxo ABC', valuationChf: 80 }],
      accounts: [{ currentBalance: 35 }],
    });
  });

  it.each(['INSERT ON holdings', 'UPDATE ON accounts'])('rolls back when %s fails', async (stage) => {
    const before = stored();
    get.mockResolvedValueOnce(positions).mockResolvedValueOnce(accounts).mockResolvedValueOnce({ CashBalance: 35 });
    sqlite.exec(`CREATE TEMP TRIGGER fail_write BEFORE ${stage} BEGIN SELECT RAISE(ABORT, 'write failed'); END`);
    try {
      await expect(syncSaxoPortfolio()).rejects.toThrow();
      expect(stored()).toEqual(before);
    } finally {
      sqlite.exec('DROP TRIGGER fail_write');
    }
  });

  it('keeps existing positions when the response lacks a position list', async () => {
    const before = stored();
    get.mockResolvedValueOnce({});
    await expect(syncSaxoPortfolio()).rejects.toThrow();
    expect(stored()).toEqual(before);
  });

  it('records an explicitly empty portfolio and keeps prior cash if the balance lookup fails', async () => {
    get.mockResolvedValueOnce({ Data: [] })
      .mockResolvedValueOnce({ Data: [...accounts.Data, { ...accounts.Data[0], AccountKey: 'second' }] })
      .mockResolvedValueOnce({ CashBalance: 40 })
      .mockRejectedValueOnce(new Error('balance unavailable'));
    expect(await syncSaxoPortfolio()).toMatchObject({ positions: 0, accountsUpdated: 0 });
    expect(stored()).toMatchObject({
      holdings: [emptySnapshotRow('Saxo', date)],
      accounts: [{ currentBalance: 25 }],
    });
  });
});
