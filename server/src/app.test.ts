import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

const dir = await vi.hoisted(async () => {
  const { createTempDbDir } = await import('./test-utils/db.js');
  return createTempDbDir('app-test');
});

import app from './app.js';
import { db, sqlite } from './db/connection.js';
import * as schema from './db/schema.js';
import { deleteWallet } from './services/crypto.service.js';
import { logger } from './utils/logger.js';
import { isSalaryText } from './utils/salary.js';
import { clearAllTables, closeAndRemove, migrateTestDb } from './test-utils/db.js';

beforeAll(() => migrateTestDb(db));
beforeEach(() => {
  clearAllTables(sqlite);
  vi.unstubAllEnvs();
  for (const key of ['AUTH_USERNAME', 'AUTH_PASSWORD', 'AUTH_DISABLED', 'CLIENT_URL', 'SALARY_PATTERNS']) vi.stubEnv(key, undefined);
});
afterAll(() => {
  vi.unstubAllEnvs();
  closeAndRemove(sqlite, dir);
});

describe('access', () => {
  it('serves localhost without a password, but no other host name', async () => {
    await request(app).get('/api/health').expect(200);
    await request(app).get('/api/health').set('Host', 'evil.example:3001').expect(403);
  });

  it('asks for the password once one is set', async () => {
    vi.stubEnv('AUTH_USERNAME', 'demo');
    vi.stubEnv('AUTH_PASSWORD', 'demo:pass');
    await request(app).get('/api/health').expect(401);
    await request(app).get('/api/health').set('Host', 'budget.example').auth('demo', 'demo:pass').expect(200);
  });

  it('refuses every request in production when no password is set', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    await request(app).get('/api/health').expect(503);
  });

  it('refuses writes started by another website', async () => {
    const post = () => request(app).post('/api/crypto/wallets').send({});
    // 400 = reached validation, so the guard let it through
    await post().expect(400);
    await post().set('Sec-Fetch-Site', 'same-origin').expect(400);
    await post().set('Sec-Fetch-Site', 'cross-site').set('Origin', 'https://evil.example').expect(403);
    await post().set('Origin', 'https://evil.example').expect(403);
    vi.stubEnv('CLIENT_URL', 'http://localhost:5173');
    await post().set('Sec-Fetch-Site', 'same-site').set('Origin', 'http://localhost:5173').expect(400);
  });
});

describe('errors', () => {
  it('answers unknown API paths with a JSON 404', async () => {
    const res = await request(app).get('/api/nope').expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('reports bad bodies and uploads as client errors', async () => {
    await request(app).post('/api/crypto/wallets').type('json').send('{oops').expect(400);
    await request(app).post('/api/import/yuh').attach('file', Buffer.from('x'), { filename: 'a.exe', contentType: 'application/x-msdownload' }).expect(415);
    await request(app).post('/api/investments/preview/nobank').attach('file', Buffer.from('x'), 'a.pdf').expect(400);
  });
});

describe('statement privacy', () => {
  it('keeps joint statement amounts and booking text in the response only', async () => {
    const csv = [
      '"Date";"Booking text";"Debit CHF";"Credit CHF";"Balance CHF"',
      '"27.02.2026";"Debit written order: Notary FixtureMarker";"100000.00";"";"3245.67"',
      '"26.02.2026";"Purchase ZKB Visa Debit card: Test Store";"47.00";"";"103245.67"',
    ].join('\n');
    const info = vi.spyOn(logger, 'info');
    try {
      const res = await request(app).post('/api/import/zkb-joint')
        .attach('file', Buffer.from(csv), 'joint.csv').expect(200);
      expect(res.body.data.balanceUpdated.balance).toBe(3245.67);
      expect(res.body.data.skippedCapitalEvents[0].description).toContain('FixtureMarker');
      const logs = JSON.stringify(info.mock.calls);
      expect(logs).toContain('Import completed');
      expect(logs).not.toMatch(/FixtureMarker|3245\.67|100000\.00/);
    } finally {
      info.mockRestore();
    }
  });

  it('stores only the final four card digits on import', async () => {
    const csv = [
      'Transaction date,Description,Merchant,Card number,Currency,Amount,Debit/Credit,Transaction Type',
      '10.05.2026,Book,Test Store,0000-0000-0000-1234,CHF,13.50,Debit,Purchase',
      '11.05.2026,Pen,Test Store,XXXX-5678,CHF,3.00,Debit,Purchase',
      '12.05.2026,Paper,Test Store,0000-XXXX,CHF,5.00,Debit,Purchase',
    ].join('\n');
    await request(app).post('/api/import/swisscard').attach('file', Buffer.from(csv), 'card.csv').expect(200);
    const rows = db.select().from(schema.transactions).orderBy(schema.transactions.date).all();
    expect(rows.map((row) => row.cardNumber)).toEqual(['1234', '5678', null]);
  });
});

describe('transaction export', () => {
  it('writes a CSV without duplicates or live formulas', async () => {
    const row = { source: 'yuh', date: '2026-01-02', amount: -12.5, currency: 'CHF' };
    db.insert(schema.transactions).values([
      { ...row, description: '=1+1' },
      { ...row, description: 'copy', isDuplicate: true },
    ]).run();
    const res = await request(app).get('/api/transactions/export/csv').expect(200).expect('Content-Type', /text\/csv/);
    const lines = res.text.split('\r\n');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain("'=1+1");
    expect(lines[1]).toContain(',-12.5,CHF');
  });
});

it('deletes a crypto wallet together with its positions', async () => {
  const wallet = db.insert(schema.cryptoWallets).values({ address: '0xabc', label: 'Test' }).returning().get();
  db.insert(schema.cryptoPositions).values({ walletId: wallet.id, name: 'Ether', symbol: 'ETH', quantity: 1, valueChf: 10, positionType: 'wallet', syncedAt: '2026-01-01' }).run();
  await deleteWallet(wallet.id);
  expect(db.select().from(schema.cryptoWallets).all()).toEqual([]);
  expect(db.select().from(schema.cryptoPositions).all()).toEqual([]);
});

it('detects salary only from the configured employer names', () => {
  expect(isSalaryText('ACME AG December')).toBe(false);
  vi.stubEnv('SALARY_PATTERNS', 'acme\\s*ag, other gmbh');
  expect(isSalaryText('ACME AG December')).toBe(true);
  expect(isSalaryText('Someone else')).toBe(false);
});
