import { describe, it, expect } from 'vitest';
import { parseSwisscardCsv } from './swisscard-csv.js';

// Synthetic fixtures only — no real statement data.

const HEADER =
  'Transaction date,Description,Merchant,Card number,Currency,Amount,Debit/Credit,Transaction Type,Merchant Category';

function csv(rows: string[]): string {
  return [HEADER, ...rows].join('\n');
}

describe('parseSwisscardCsv', () => {
  it('classifies a CREDIT row with a Refund raw type as income (offsets spending)', () => {
    const content = csv([
      '10.05.2026,Gadget Hub Zurich,Gadget Hub,XXXX-1111,CHF,-49.90,Credit,Refund,Electronics Stores',
    ]);
    const { transactions, errors } = parseSwisscardCsv(content);

    expect(errors).toHaveLength(0);
    expect(transactions).toHaveLength(1);
    expect(transactions[0]!.transactionType).toBe('income');
    // Credit rows are normalised to positive amounts
    expect(transactions[0]!.amount).toBe(49.9);
  });

  it('classifies a CREDIT row with a Payment/Thank You raw type as transfer (bill payment)', () => {
    const content = csv([
      '15.05.2026,Payment received - Thank You,,XXXX-1111,CHF,-850.00,Credit,Payment,',
    ]);
    const { transactions, errors } = parseSwisscardCsv(content);

    expect(errors).toHaveLength(0);
    expect(transactions).toHaveLength(1);
    expect(transactions[0]!.transactionType).toBe('transfer');
    expect(transactions[0]!.amount).toBe(850);
  });

  it('classifies an ordinary DEBIT purchase as spending with a negative amount', () => {
    const content = csv([
      '18.05.2026,Alpine Grocers,Alpine Grocers,XXXX-1111,CHF,55.20,Debit,Purchase,Grocery Stores And Supermarkets',
    ]);
    const { transactions, errors } = parseSwisscardCsv(content);

    expect(errors).toHaveLength(0);
    expect(transactions).toHaveLength(1);
    expect(transactions[0]!.transactionType).toBe('spending');
    // Swisscard positive raw amounts are debits — normalised to negative
    expect(transactions[0]!.amount).toBe(-55.2);
    expect(transactions[0]!.date).toBe('2026-05-18');
    // MCC description maps to an internal category
    expect(transactions[0]!.category).toBe('Groceries');
  });

  it('types only real fees as fee, not a merchant with "coffee" in the name', () => {
    const { transactions } = parseSwisscardCsv(csv([
      '01.05.2026,ALPINE COFFEE BAR,,XXXX-1111,CHF,5.50,Debit,,',
      '02.05.2026,KAFFEEHAUS MUSTER,,XXXX-1111,CHF,6.50,Debit,,',
      '03.05.2026,ANNUAL FEE,,XXXX-1111,CHF,"1,220.50",Debit,,',
    ]));
    expect(transactions.map((t) => [t.transactionType, t.amount])).toEqual([
      ['spending', -5.5], ['spending', -6.5], ['fee', -1220.5],
    ]);
  });
});
