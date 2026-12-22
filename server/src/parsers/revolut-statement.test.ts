import { describe, it, expect } from 'vitest';
import { parseRevolutStatementV2 } from './revolut-statement.js';

// Synthetic fixtures only — no real statement data.

const statement = (...lines: string[]) =>
  ['"Current Accounts Transaction Statements",,,,,,,', ...lines].join('\n');

describe('parseRevolutStatementV2', () => {
  it('reads the native amount when the CHF equivalent is in parentheses', () => {
    const { transactions, errors } = parseRevolutStatementV2(statement(
      '"Personal Account (EUR)",,,,,,,',
      'Date,Description,Category,"Money in/out",Balance,"Tax withheld","Other taxes",Fees',
      '"May 3, 2026","Test Shop",Merchant,"-€45.00 (-41.36 CHF)","€55.00 (50.55 CHF)","€0.00","€0.00","€0.00"',
    ));
    expect(errors).toHaveLength(0);
    expect(transactions).toMatchObject([{ date: '2026-05-03', amount: -45, currency: 'EUR' }]);
  });

  it('reads the native amount, not the CHF one, when they are separate columns', () => {
    const { transactions, errors } = parseRevolutStatementV2(statement(
      '"Personal Account (CHF)",,,,,,,,,,,,',
      'Date,Description,Category,"Money in/out",Balance,"Tax withheld","Other taxes",Fees,,,,,',
      '"Jul 1, 2026","Test Cafe",Merchant,"-12.00 CHF","88.00 CHF","0.00 CHF","0.00 CHF","0.00 CHF",,,,,',
      '"Personal Account (THB)",,,,,,,,,,,,',
      'Date,Description,Category,"Money in/out","Money in/out",Balance,Balance,"Tax withheld","Tax withheld","Other taxes","Other taxes",Fees,Fees',
      '"Jul 2, 2026","Test Market",Merchant,"-100.50 CHF","-4,000.00 THB","50.00 CHF","2,000.00 THB","0.00 CHF","0.00 THB","0.00 CHF","0.00 THB","0.00 CHF","0.00 THB"',
      '"Savings (CHF)",,,,,,,,,,,,',
      'Date,Description,Category,"Money in/out",Balance,"Tax withheld","Other taxes",Fees,,,,,',
      '"Jul 6, 2026","To pocket CHF Savings from CHF",Others,"15.00 CHF","15.00 CHF","0.00 CHF","0.00 CHF","0.00 CHF",,,,,',
    ));
    expect(errors).toHaveLength(0);
    expect(transactions).toMatchObject([
      { amount: -12, currency: 'CHF', transactionType: 'spending' },
      { amount: -4000, currency: 'THB', transactionType: 'spending' },
      { amount: 15, currency: 'CHF', transactionType: 'transfer' },
    ]);
  });

  it('keeps top-ups and Revolut-internal moves out of income, and nets refunds', () => {
    const { transactions } = parseRevolutStatementV2(statement(
      '"Personal Account (CHF)",,,,,,,',
      'Date,Description,Category,"Money in/out",Balance,"Tax withheld","Other taxes",Fees',
      '"Jul 2, 2026","Payment from SOMEONE",Deposit,"1,000.00 CHF","1,000.00 CHF","0.00 CHF","0.00 CHF","0.00 CHF"',
      '"Jul 3, 2026","Revolut Bank UAB",Others,"500.00 CHF","1,500.00 CHF","0.00 CHF","0.00 CHF","0.00 CHF"',
      '"Jul 4, 2026","Test Shop",Refund,"10.00 CHF","1,510.00 CHF","0.00 CHF","0.00 CHF","0.00 CHF"',
    ));
    expect(transactions.map((t) => [t.amount, t.transactionType])).toEqual([
      [1000, 'transfer'],
      [500, 'transfer'],
      [10, 'refund'],
    ]);
  });
});
