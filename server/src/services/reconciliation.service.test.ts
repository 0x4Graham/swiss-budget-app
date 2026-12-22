/** Reconciliation per account: currencies stay apart and savings-pot moves leave the balance alone. */
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

const testDir = await vi.hoisted(async () => {
  const { createTempDbDir } = await import('../test-utils/db.js');
  return createTempDbDir('reconciliation-service-test');
});

import { db, sqlite } from '../db/connection.js';
import * as schema from '../db/schema.js';
import { getReconciliation, upsertStatementBalance } from './reconciliation.service.js';
import { importFromSource } from './transaction.service.js';
import { clearAllTables, closeAndRemove, migrateTestDb } from '../test-utils/db.js';

beforeAll(() => migrateTestDb(db));
beforeEach(() => clearAllTables(sqlite));
afterAll(() => closeAndRemove(sqlite, testDir));

it('reconciles each currency account and ignores savings-pot moves', async () => {
  await db.insert(schema.accounts).values([
    { id: 1, name: 'Yuh CHF', source: 'yuh', currency: 'CHF' },
    { id: 2, name: 'Yuh EUR', source: 'yuh', currency: 'EUR' },
  ]);
  const row = { date: '2026-03-10', transactionType: 'transfer' as const };
  importFromSource(db, 'yuh', (currency) => (currency === 'EUR' ? 2 : 1), [
    { ...row, description: 'Shop', amount: -40, currency: 'CHF', rawType: 'CARD_TRANSACTION_OUT' },
    { ...row, description: 'Withdrawal from «Trip»', amount: 500, currency: 'CHF', rawType: 'GOAL_WITHDRAWAL' },
    { ...row, description: 'Cafe', amount: -10, currency: 'EUR', rawType: 'CARD_TRANSACTION_OUT' },
    { ...row, description: 'Deposit to «Trip»', amount: -200, currency: 'EUR', rawType: 'GOAL_DEPOSIT' },
  ], 'batch');
  await upsertStatementBalance({ accountId: 1, year: 2026, month: 3, openingBalance: 1000, closingBalance: 960, currency: 'CHF' });
  await upsertStatementBalance({ accountId: 2, year: 2026, month: 3, openingBalance: 300, closingBalance: 290, currency: 'EUR' });

  const { accounts } = await getReconciliation(2026, 3);
  expect(accounts.map((a) => [a.accountName, a.importedMovement, a.status])).toEqual([
    ['Yuh CHF', -40, 'matched'],
    ['Yuh EUR', -10, 'matched'],
  ]);
});
