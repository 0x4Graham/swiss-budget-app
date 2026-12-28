import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import axios from 'axios';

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
  for (const key of ['AUTH_USERNAME', 'AUTH_PASSWORD', 'AUTH_DISABLED', 'HOST', 'CLIENT_URL', 'SALARY_PATTERNS']) vi.stubEnv(key, undefined);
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

  it.each([
    ['127.0.0.1', '127.0.0.1:3001'],
    ['localhost', 'LOCALHOST'],
    ['::1', '[::1]:3001'],
  ])('checks Host on passwordless production listeners bound to %s', async (bind, host) => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('AUTH_DISABLED', 'true');
    vi.stubEnv('HOST', bind);
    await request(app).get('/api/health').set('Host', host).expect(200);
    const res = await request(app).get('/api/health').set('Host', 'other.example:3001').expect(403);
    expect(res.body.error.code).toBe('FORBIDDEN_HOST');
  });

  it('checks Host before answering CORS preflights', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('AUTH_DISABLED', 'true');
    const preflight = () => request(app).options('/api/health')
      .set('Origin', 'http://localhost:5173').set('Access-Control-Request-Method', 'GET');
    await preflight().set('Host', 'localhost:3001').expect(204);
    await preflight().set('Host', 'other.example:3001').expect(403);
  });

  it('preserves explicit passwordless access on a non-loopback listener', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('AUTH_DISABLED', 'true');
    vi.stubEnv('HOST', '0.0.0.0');
    await request(app).get('/api/health').set('Host', 'budget.example').expect(200);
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

  it('rejects unreadable workbooks before creating an account or recording a completed import', async () => {
    const res = await request(app).post('/api/import/etherfi')
      .attach('file', Buffer.from('PK incomplete'), 'test.xlsx').expect(422);
    expect(res.body.error.code).toBe('PARSE_ERROR');
    expect(db.select().from(schema.accounts).all()).toEqual([]);
    expect(db.select().from(schema.importBatches).all()).toEqual([]);
  });
});

describe('UBS and PostFinance imports', () => {
  const ubs = (currency: string, date: string, balance: string) => Buffer.from([
    'IBAN:;CH93 0076 2011 6238 5295 7;',
    '',
    'Trade date;Trade time;Booking date;Value date;Currency;Debit;Credit;Individual amount;Balance;Transaction no.;Description1;Description2;Description3;Footnotes;',
    `${date};10:00:00;${date};${date};${currency};-20.00;;;${balance};T1;"Test Store;Teststrasse 1; 8000 Zürich; CH";Debit card payment;;;`,
  ].join('\n'));
  const send = (source: string, file: Buffer) =>
    request(app).post(`/api/import/${source}`).attach('file', file, 'statement.csv');

  it('updates the balance, skips repeats and keeps a EUR statement off the CHF balance', async () => {
    const chf = await send('ubs', ubs('CHF', '2026-03-10', '1000.00')).expect(200);
    expect(chf.body.data).toMatchObject({ imported: 1, balanceUpdated: { date: '2026-03-10', balance: 1000 } });
    // Same booking in a different file
    const again = await send('ubs', Buffer.concat([ubs('CHF', '2026-03-10', '1000.00'), Buffer.from('\n')])).expect(200);
    expect(again.body.data).toMatchObject({ imported: 0, duplicates: 1 });

    const eur = await send('ubs', ubs('EUR', '2026-03-11', '55.00')).expect(200);
    expect(eur.body.data.balanceUpdated).toBeUndefined();
    expect(db.select().from(schema.accounts).all()).toEqual([
      expect.objectContaining({ name: 'UBS CHF', currency: 'CHF', currentBalance: 1000 }),
    ]);
  });

  it('reads a Latin-1 PostFinance file', async () => {
    const csv = 'W\u00e4hrung:;CHF\n\nDatum;Bewegungstyp;Avisierungstext;Gutschrift in CHF;Lastschrift in CHF;Label;Kategorie\n15.12.2025;Buchung;B\u00e4ckerei Muster;;-12.5;;\n';
    await send('postfinance', Buffer.from(csv, 'latin1')).expect(200);
    expect(db.select().from(schema.transactions).all()).toEqual([
      expect.objectContaining({ description: 'B\u00e4ckerei Muster', amount: -12.5, currency: 'CHF', source: 'postfinance' }),
    ]);
    expect(db.select().from(schema.accounts).get()?.name).toBe('PostFinance CHF');
  });

  it('refuses another file without creating an account', async () => {
    for (const source of ['ubs', 'postfinance']) {
      const res = await send(source, Buffer.from('Date;Amount\n2026-01-01;5\n')).expect(422);
      expect(res.body.error.message).toContain('Credit card statements');
    }
    expect(db.select().from(schema.accounts).all()).toEqual([]);
    expect(db.select().from(schema.importBatches).all()).toEqual([]);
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

describe('crypto sync without a Zerion key', () => {
  it('names the missing key and keeps the last synced values', async () => {
    vi.stubEnv('ZERION_API_KEY', undefined);
    const wallet = db.insert(schema.cryptoWallets).values({ address: '0xexample', totalValueChf: 10 }).returning().get();
    const missing = { code: 'ZERION_NOT_CONFIGURED', message: expect.stringContaining('Settings') };

    const sync = await request(app).post(`/api/crypto/sync/${wallet.id}`).expect(503);
    expect(sync.body.error).toMatchObject(missing);
    const positions = await request(app).get(`/api/crypto/wallets/${wallet.id}/positions`).expect(503);
    expect(positions.body.error).toMatchObject(missing);
    const all = await request(app).post('/api/crypto/sync-all').expect(200);
    expect(all.body.data).toEqual([expect.objectContaining({ id: wallet.id, ok: false, error: missing.message })]);

    expect(db.select().from(schema.cryptoWallets).all()).toEqual([wallet]);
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

describe('OpenAI-compatible models', () => {
  const secret = 'synthetic-provider-key';
  const completion = (content: string) => ({ data: { choices: [{ message: { content } }] } });

  beforeEach(() => {
    vi.stubEnv('OPENAI_COMPATIBLE_BASE_URL', 'http://localhost:8080/private/v1');
    vi.stubEnv('OPENAI_COMPATIBLE_MODEL', 'test-chat');
    vi.stubEnv('OPENAI_COMPATIBLE_API_KEY', secret);
  });

  afterEach(() => { vi.restoreAllMocks(); });

  it.each([undefined, 'false', 'true'])('applies the report opt-out (%s) independently of categories', async (setting) => {
    vi.stubEnv('OPENAI_COMPATIBLE_DISABLE_CATEGORY_REASONING', setting === 'true' ? 'false' : 'true');
    vi.stubEnv('OPENAI_COMPATIBLE_DISABLE_REPORT_REASONING', setting);
    const post = vi.spyOn(axios, 'post').mockResolvedValue(completion('A summary'));
    await request(app).get('/api/reports/2026/6').expect(200);
    await request(app).post('/api/reports/2026/6/chat').send({ question: 'How much did I save?' }).expect(200);

    const effort = setting === 'true' ? { reasoning_effort: 'none' } : {};
    const common = { model: 'test-chat', messages: expect.any(Array), stream: false };
    expect(post.mock.calls.map(([, body]) => body)).toStrictEqual([
      { ...common, max_completion_tokens: 800, ...effort },
      { ...common, max_completion_tokens: 512, ...effort },
    ]);
  });

  it('uses the existing fallbacks without resending a report on rejection', async () => {
    vi.stubEnv('OPENAI_COMPATIBLE_DISABLE_REPORT_REASONING', 'true');
    const post = vi.spyOn(axios, 'post').mockRejectedValue(new Error(secret));
    const report = await request(app).get('/api/reports/2026/6').expect(200);
    const chat = await request(app).post('/api/reports/2026/6/chat').send({ question: 'Savings?' }).expect(200);
    expect(report.body.data.commentary.length).toBeGreaterThan(0);
    expect(chat.body.data.answer).toContain('Try again.');
    expect(report.text + chat.text).not.toContain(secret);
    expect(post).toHaveBeenCalledTimes(2);
  });

  it('supports history without model discovery and keeps credentials server-side', async () => {
    const get = vi.spyOn(axios, 'get').mockRejectedValue(new Error('Model listing unavailable'));
    const post = vi.spyOn(axios, 'post').mockResolvedValue(completion('30%'));
    const settings = await request(app).get('/api/settings').expect(200);
    expect(settings.body.data.features).toMatchObject({
      aiProvider: 'openai-compatible', aiModel: 'test-chat', aiEnabled: true,
      aiModelListed: false, ollamaEnabled: false,
    });
    expect(settings.text).not.toContain(secret);
    expect(settings.text).not.toContain('/private/v1');

    const history = [{ role: 'user', content: 'Spending?' }, { role: 'assistant', content: 'CHF 3,500' }];
    const question = 'What percentage was left?';
    const res = await request(app).post('/api/reports/2026/6/chat').send({ history, question }).expect(200);
    expect(res.body.data.answer).toBe('30%');
    expect(get).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith('/chat/completions', expect.objectContaining({
      messages: [
        { role: 'system', content: expect.stringContaining('Savings rate') },
        ...history,
        { role: 'user', content: question },
      ],
      max_completion_tokens: 512,
    }), expect.anything());
  });

  it('keeps leading numbers in commentary while stripping list markers', async () => {
    const lines = [
      '30% of your income went to housing.',
      '2.5% of your income went to transport.',
      '3 purchases account for most of your spending.',
      'Your savings grew this month.',
    ];
    const content = [lines[0], lines[1], `1) ${lines[2]}`, `- ${lines[3]}`].join('\n');
    vi.spyOn(axios, 'post').mockResolvedValue(completion(content));
    const res = await request(app).get('/api/reports/2026/6').expect(200);
    expect(res.body.data.commentary).toEqual(lines);
  });

  it('retries after a failed health assessment and caches the model result', async () => {
    vi.stubEnv('OPENAI_COMPATIBLE_DISABLE_REPORT_REASONING', 'true');
    vi.stubEnv('OPENAI_COMPATIBLE_DISABLE_CATEGORY_REASONING', 'true');
    const insight = { severity: 'info', title: 'Cash balance', description: 'No debt recorded.' };
    const post = vi.spyOn(axios, 'post')
      .mockRejectedValueOnce(new Error(secret))
      .mockResolvedValue(completion(JSON.stringify(insight)));
    const health = () => request(app).get('/api/networth/health').expect(200);
    const fallback = await health();
    expect(fallback.body.data[0].title).toBe('Net worth overview');
    expect(fallback.text).not.toContain(secret);
    expect((await health()).body.data).toEqual([insight]);
    expect((await health()).body.data).toEqual([insight]);
    expect(post).toHaveBeenCalledTimes(2);
    expect(post.mock.calls[0]?.[1]).not.toHaveProperty('reasoning_effort');
  });
});
