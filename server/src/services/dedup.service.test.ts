import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ParsedTransaction } from '../types/index.js';

// The shared db connection resolves DATABASE_PATH at import time, so point it
// at a throwaway file BEFORE importing anything that touches the connection.
// Vitest isolates each test file in its own worker, so this does not leak.
const tempDir = mkdtempSync(join(tmpdir(), 'budget-dedup-test-'));
process.env.DATABASE_PATH = join(tempDir, 'test.db');
process.env.LOG_LEVEL = 'silent';

const { db, sqlite } = await import('../db/connection.js');
const schema = await import('../db/schema.js');
const { findDuplicates } = await import('./dedup.service.js');

// Minimal transactions table — mirrors server/drizzle migrations for the
// columns the dedup service reads and the insert helper writes.
sqlite.exec(`
  CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id INTEGER,
    source TEXT NOT NULL,
    date TEXT NOT NULL,
    description TEXT NOT NULL,
    merchant TEXT,
    amount REAL NOT NULL,
    currency TEXT NOT NULL,
    amount_chf REAL,
    foreign_currency TEXT,
    foreign_amount REAL,
    category TEXT,
    category_confidence REAL,
    category_source TEXT,
    transaction_type TEXT,
    raw_type TEXT,
    card_number TEXT,
    location TEXT,
    is_duplicate INTEGER DEFAULT 0,
    is_work_related INTEGER DEFAULT 0,
    import_batch_id TEXT,
    created_at TEXT,
    mortgage_account TEXT,
    spread_start TEXT,
    spread_months INTEGER,
    personal_share REAL
  );
`);

afterAll(() => {
  sqlite.close();
  rmSync(tempDir, { recursive: true, force: true });
});

function makeTx(overrides: Partial<ParsedTransaction> = {}): ParsedTransaction {
  return {
    date: '2026-05-10',
    description: 'Coffee Corner',
    amount: -4.5,
    currency: 'CHF',
    transactionType: 'spending',
    rawType: 'CARD_TRANSACTION_OUT',
    ...overrides,
  };
}

async function insertExisting(overrides: Partial<ParsedTransaction> = {}): Promise<void> {
  const tx = makeTx(overrides);
  await db.insert(schema.transactions).values({
    source: 'yuh',
    date: tx.date,
    description: tx.description,
    amount: tx.amount,
    currency: tx.currency,
    transactionType: tx.transactionType,
    rawType: tx.rawType,
  });
}

describe('findDuplicates', () => {
  beforeEach(() => {
    sqlite.exec('DELETE FROM transactions;');
  });

  it('lets each existing row absorb at most one incoming transaction', async () => {
    // ONE existing row, TWO identical incoming rows (e.g. two real identical
    // purchases): only one may be flagged as a duplicate.
    await insertExisting();

    const incoming = [makeTx(), makeTx()];
    const { duplicateIndices } = await findDuplicates(incoming, 'yuh');

    expect(duplicateIndices.size).toBe(1);
    expect(duplicateIndices.has(0)).toBe(true);
    expect(duplicateIndices.has(1)).toBe(false);
  });

  it('does not dedupe across a currency mismatch', async () => {
    await insertExisting({ currency: 'CHF' });

    const incoming = [makeTx({ currency: 'EUR' })];
    const { duplicateIndices } = await findDuplicates(incoming, 'yuh');

    expect(duplicateIndices.size).toBe(0);
  });

  it('keeps a repeat purchase the day after the last imported one', async () => {
    await insertExisting({ date: '2026-05-10' });
    // The new file starts on the 11th, so the row of the 10th is a different purchase.
    const { duplicateIndices } = await findDuplicates([makeTx({ date: '2026-05-11' })], 'yuh');
    expect(duplicateIndices.size).toBe(0);
  });

  it('keeps the new day when an overlapping file repeats the old one', async () => {
    await insertExisting({ date: '2026-05-10' });
    const incoming = [makeTx({ date: '2026-05-11' }), makeTx({ date: '2026-05-10' })];
    const { duplicateIndices } = await findDuplicates(incoming, 'yuh');
    expect([...duplicateIndices]).toEqual([1]);
  });

  it('looks one day back across the end of summer time', async () => {
    await insertExisting({ date: '2026-10-25' });
    const incoming = [makeTx({ date: '2026-10-26' }), makeTx({ date: '2026-10-24', description: 'Other', amount: -1 })];
    expect((await findDuplicates(incoming, 'yuh')).duplicateIndices.has(0)).toBe(true);
  });

  it('fails instead of importing everything when the ledger cannot be read', async () => {
    sqlite.exec('ALTER TABLE transactions RENAME TO tx_away;');
    try {
      await expect(findDuplicates([makeTx()], 'yuh')).rejects.toThrow();
    } finally {
      sqlite.exec('ALTER TABLE tx_away RENAME TO transactions;');
    }
  });

  it('matches a payment the bank moved by a day, but not by more', async () => {
    await insertExisting({ date: '2026-05-10' });

    const incoming = [
      makeTx({ date: '2026-05-09', description: 'Bakery', amount: -2 }), // the file covers the 10th
      makeTx({ date: '2026-05-11' }), // moved from the 10th → duplicate
      makeTx({ date: '2026-05-13' }), // outside window → kept
    ];
    const { duplicateIndices } = await findDuplicates(incoming, 'yuh');

    expect([...duplicateIndices]).toEqual([1]);
  });
});
