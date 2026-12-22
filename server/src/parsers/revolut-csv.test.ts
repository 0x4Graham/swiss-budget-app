import { describe, it, expect } from 'vitest';
import { parseRevolutCsv } from './revolut-csv.js';

// Synthetic fixtures only — no real statement data.

const HEADER =
  'Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance';

function csv(rows: string[]): string {
  return [HEADER, ...rows].join('\n');
}

describe('parseRevolutCsv', () => {
  it('classifies TOPUP as transfer, never income', () => {
    const content = csv([
      'TOPUP,Current,2026-04-01 09:00:00,2026-04-01 09:00:01,Top-Up by *4321,200.00,0.00,CHF,COMPLETED,200.00',
    ]);
    const { transactions, errors } = parseRevolutCsv(content);

    expect(errors).toHaveLength(0);
    expect(transactions).toHaveLength(1);
    expect(transactions[0]!.transactionType).toBe('transfer');
    expect(transactions[0]!.category).toBe('Internal Transfer');
  });

  it('classifies a negative CARD_PAYMENT as spending', () => {
    const content = csv([
      'CARD_PAYMENT,Current,2026-04-02 12:30:00,2026-04-03 08:00:00,Grocery Planet,-45.30,0.00,CHF,COMPLETED,154.70',
    ]);
    const { transactions, errors } = parseRevolutCsv(content);

    expect(errors).toHaveLength(0);
    expect(transactions).toHaveLength(1);
    expect(transactions[0]!.transactionType).toBe('spending');
    expect(transactions[0]!.amount).toBe(-45.3);
    expect(transactions[0]!.date).toBe('2026-04-03');
  });

  it('classifies a TRANSFER row described as "Payment from Sam Rivera" as transfer', () => {
    const content = csv([
      'TRANSFER,Current,2026-04-05 10:00:00,2026-04-05 10:00:02,Payment from Sam Rivera,300.00,0.00,CHF,COMPLETED,454.70',
    ]);
    const { transactions } = parseRevolutCsv(content);

    expect(transactions).toHaveLength(1);
    expect(transactions[0]!.transactionType).toBe('transfer');
  });

  it('classifies Card Refund as income', () => {
    const content = csv([
      'Card Refund,Current,2026-04-06 15:00:00,2026-04-07 09:00:00,Refund from Gadget Hub,19.99,0.00,CHF,COMPLETED,474.69',
    ]);
    const { transactions } = parseRevolutCsv(content);

    expect(transactions).toHaveLength(1);
    expect(transactions[0]!.transactionType).toBe('income');
    expect(transactions[0]!.category).toBe('Income');
  });

  it('skips rows whose state is not COMPLETED', () => {
    const content = csv([
      'CARD_PAYMENT,Current,2026-04-08 11:00:00,2026-04-08 11:00:00,Pending Cafe,-8.00,0.00,CHF,PENDING,466.69',
      'CARD_PAYMENT,Current,2026-04-08 12:00:00,2026-04-08 12:00:00,Reverted Shop,-15.00,0.00,CHF,REVERTED,466.69',
      'CARD_PAYMENT,Current,2026-04-08 13:00:00,2026-04-08 13:05:00,Completed Kiosk,-3.50,0.00,CHF,COMPLETED,463.19',
    ]);
    const { transactions, errors } = parseRevolutCsv(content);

    expect(errors).toHaveLength(0);
    expect(transactions).toHaveLength(1);
    expect(transactions[0]!.description).toBe('Completed Kiosk');
  });

  it('books the fee as its own row, and a fee-only row once', () => {
    const { transactions } = parseRevolutCsv(csv([
      'ATM,Current,2026-04-09 09:00:00,2026-04-09 09:00:00,Cash at ATM,-100.00,2.00,CHF,COMPLETED,98.00',
      'FEE,Current,2026-04-10 09:00:00,2026-04-10 09:00:00,Plan fee,0.00,7.99,CHF,COMPLETED,90.01',
    ]));
    expect(transactions.map((t) => [t.description, t.amount, t.transactionType === 'fee'])).toEqual([
      ['Cash at ATM', -100, false], ['Fee: Cash at ATM', -2, true], ['Plan fee', -7.99, true],
    ]);
  });

  it('accepts a localised completed state and reports an unknown one', () => {
    const { transactions, errors } = parseRevolutCsv(csv([
      'CARD_PAYMENT,Current,2026-04-08 13:00:00,2026-04-08 13:05:00,Kiosk,"-1,234.50",0.00,CHF,ABGESCHLOSSEN,1.00',
      'CARD_PAYMENT,Current,2026-04-08 13:00:00,2026-04-08 13:05:00,Kiosk,-3.50,0.00,CHF,MYSTERY,1.00',
    ]));
    expect(transactions.map((t) => t.amount)).toEqual([-1234.5]);
    expect(errors).toHaveLength(1);
  });
});
