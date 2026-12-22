import { describe, it, expect } from 'vitest';
import { parseYuhCsv } from './yuh-csv.js';

// Synthetic fixtures only — no real statement data.

const V2_HEADER =
  'Date;Order #;Transaction;Symbol;Name;ISIN;Quantity;Unit price;Costs;Accrued Interest;Net Amount;Balance;Currency';

function v2Csv(rows: string[]): string {
  return [V2_HEADER, ...rows].join('\n');
}

const V1_HEADER = 'Date;Activity Type;Description;Credit;Debit;Currency';

function v1Csv(rows: string[]): string {
  return [V1_HEADER, ...rows].join('\n');
}

describe('parseYuhCsv V2 format', () => {
  it('classifies a Credit row from the account holder as transfer, not income', () => {
    const csv = v2Csv([
      '05-06-2026 10:15:42;ORD-1001;Credit;;Sam Rivera;;;;;;500.00;1500.00;CHF',
    ]);
    const { transactions, errors } = parseYuhCsv(csv);

    expect(errors).toHaveLength(0);
    expect(transactions).toHaveLength(1);
    expect(transactions[0]!.transactionType).toBe('transfer');
    expect(transactions[0]!.category).toBe('Internal Transfer');
    expect(transactions[0]!.amount).toBe(500);
  });

  it('classifies a Credit row from an external party as income', () => {
    const csv = v2Csv([
      '25-06-2026 08:00:00;ORD-1002;Credit;;Acme Corp Salary;;;;;;4200.00;5700.00;CHF',
    ]);
    const { transactions, errors } = parseYuhCsv(csv);

    expect(errors).toHaveLength(0);
    expect(transactions).toHaveLength(1);
    expect(transactions[0]!.transactionType).toBe('income');
    expect(transactions[0]!.category).toBe('Income');
  });

  it('normalises Twint rows to description "Twint Payment" and merchant "Twint"', () => {
    const csv = v2Csv([
      '12-06-2026 19:30:05;ORD-1003;Twint;;Pizzeria Luna;;;;;;-32.50;5667.50;CHF',
    ]);
    const { transactions, errors } = parseYuhCsv(csv);

    expect(errors).toHaveLength(0);
    expect(transactions).toHaveLength(1);
    expect(transactions[0]!.description).toBe('Twint Payment');
    expect(transactions[0]!.merchant).toBe('Twint');
    expect(transactions[0]!.transactionType).toBe('spending');
  });

  it('parses the V2 date-with-time into YYYY-MM-DD', () => {
    const csv = v2Csv([
      '05-06-2026 10:15:42;ORD-1004;Credit;;Acme Corp Salary;;;;;;100.00;100.00;CHF',
    ]);
    const { transactions } = parseYuhCsv(csv);
    expect(transactions[0]!.date).toBe('2026-06-05');
  });
});

describe('parseYuhCsv V1 format', () => {
  it('classifies PAYMENT_TRANSACTION_IN with a self-transfer description as transfer', () => {
    const csv = v1Csv([
      "15-03-2026;PAYMENT_TRANSACTION_IN;Transfer from Sam Rivera;1'000.00;;CHF",
    ]);
    const { transactions, errors } = parseYuhCsv(csv);

    expect(errors).toHaveLength(0);
    expect(transactions).toHaveLength(1);
    expect(transactions[0]!.transactionType).toBe('transfer');
    expect(transactions[0]!.category).toBe('Internal Transfer');
    expect(transactions[0]!.amount).toBe(1000);
  });

  it('classifies PAYMENT_TRANSACTION_IN from an external party as income', () => {
    const csv = v1Csv([
      '25-03-2026;PAYMENT_TRANSACTION_IN;Salary Meridian AG;4200.00;;CHF',
    ]);
    const { transactions } = parseYuhCsv(csv);

    expect(transactions).toHaveLength(1);
    expect(transactions[0]!.transactionType).toBe('income');
  });

  it('classifies an ordinary CARD_TRANSACTION_OUT as spending with a negative amount', () => {
    const csv = v1Csv([
      '16-03-2026;CARD_TRANSACTION_OUT;Bakery Sunrise;;12.50;CHF',
    ]);
    const { transactions, errors } = parseYuhCsv(csv);

    expect(errors).toHaveLength(0);
    expect(transactions).toHaveLength(1);
    expect(transactions[0]!.transactionType).toBe('spending');
    expect(transactions[0]!.amount).toBe(-12.5);
    expect(transactions[0]!.date).toBe('2026-03-16');
  });
});

describe('parseYuhCsv automatic orders', () => {
  it('treats an auto-exchange as a transfer but a standing order as spending', () => {
    const csv = v1Csv([
      '12-08-2026;BANK_AUTO_ORDER_EXECUTED;Autoexchange Swiss francs;100.00;;EUR',
      '13-08-2026;BANK_AUTO_ORDER_EXECUTED;Standing order Example Landlord;;1500.00;CHF',
    ]);
    const { transactions, errors } = parseYuhCsv(csv);
    expect(errors).toHaveLength(0);
    expect(transactions.map((t) => t.transactionType)).toEqual(['transfer', 'spending']);
  });
});

const V3_HEADER =
  'DATE;ACTIVITY TYPE;ACTIVITY NAME;DEBIT;DEBIT CURRENCY;CREDIT;CREDIT CURRENCY;CARD NUMBER;LOCALITY;RECIPIENT;SENDER;FEES/COMMISSION;BUY/SELL;QUANTITY;ASSET;PRICE PER UNIT';
const legs = (row: string) =>
  parseYuhCsv([V3_HEADER, row].join('\n')).transactions.map((t) => [t.amount, t.currency, t.transactionType, t.category]);

describe('parseYuhCsv savings pots', () => {
  it('signs pot moves from the spendable side, although Yuh books them from the pot side', () => {
    expect(legs('10/02/2026;GOAL_WITHDRAWAL;"Withdrawal from «Trip»";-400.00;CHF;;;;;;;;;;;')[0]!.slice(0, 3)).toEqual([400, 'CHF', 'transfer']);
    expect(legs('11/02/2026;GOAL_DEPOSIT;"Deposit to «Trip»";;;250.00;EUR;;;;;;;;;')[0]!.slice(0, 3)).toEqual([-250, 'EUR', 'transfer']);
  });
});

describe('parseYuhCsv currency exchanges', () => {
  it('books both sides of an automatic exchange', () => {
    expect(legs('12/06/2026;BANK_AUTO_ORDER_EXECUTED;"Autoexchange Swiss francs";-18.50;CHF;30.00;SGD;;;;;0.18;;;;')).toEqual([
      [30, 'SGD', 'transfer', 'Internal Transfer'],
      [-18.5, 'CHF', 'transfer', 'Internal Transfer'],
    ]);
  });

  it('derives the other side of a manual exchange from asset and quantity', () => {
    expect(legs('12/06/2026;BANK_ORDER_EXECUTED;"Exchange Swiss francs";;;1100.00;USD;;;;;;;1000;CHF;1.1')).toEqual([
      [1100, 'USD', 'transfer', 'Internal Transfer'],
      [-1000, 'CHF', 'transfer', 'Internal Transfer'],
    ]);
    expect(legs('12/06/2026;BANK_ORDER_EXECUTED;"Exchange Swiss francs";-800.00;CHF;;;;;;;;;1000;USD;0.8')).toEqual([
      [-800, 'CHF', 'transfer', 'Internal Transfer'],
      [1000, 'USD', 'transfer', 'Internal Transfer'],
    ]);
  });
});
