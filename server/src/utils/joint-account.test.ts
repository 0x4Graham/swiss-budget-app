import { describe, expect, it } from 'vitest';
import type { ParsedTransaction } from '../types/index.js';
import { markJointTopUps } from './joint-account.js';

const row = (v: Partial<ParsedTransaction>): ParsedTransaction => ({
  date: '2026-12-01',
  description: 'x',
  amount: 0,
  currency: 'CHF',
  transactionType: 'spending',
  rawType: 'CARD_TRANSACTION_OUT',
  ...v,
} as ParsedTransaction);

describe('markJointTopUps', () => {
  it('turns an incoming bank transfer into an internal transfer', () => {
    const [topUp] = markJointTopUps([
      row({ description: 'Transfer from Partner', amount: 1000, transactionType: 'income', rawType: 'PAYMENT_TRANSACTION_IN' }),
    ]);
    expect(topUp).toMatchObject({ transactionType: 'transfer', category: 'Internal Transfer', categorySource: 'rule' });
  });

  it('leaves card spending, interest and rewards alone', () => {
    const rows = [
      row({ amount: -84.2, description: 'Coop' }),
      row({ amount: 1.2, transactionType: 'income', rawType: 'INTEREST_RECEIVED' }),
      row({ amount: 3, transactionType: 'income', rawType: 'REWARD_RECEIVED' }),
    ];
    expect(markJointTopUps(rows)).toEqual(rows);
  });
});
