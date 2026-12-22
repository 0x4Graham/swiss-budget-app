import { describe, it, expect } from 'vitest';
import { parsePlasmaOneCsv } from './plasma-one-csv.js';

// Synthetic fixtures only — no real statement data.

const HEADER =
  'date,type,description,transaction_hash,amount_usd,amount_usd_currency,' +
  'amount_local,amount_local_currency,fx_rate,fee,fee_currency';

function csv(rows: string[], { bom = false } = {}): string {
  return (bom ? '﻿' : '') + [HEADER, ...rows].join('\n');
}

describe('parsePlasmaOneCsv', () => {
  it('parses a USD-native card purchase as spending with a negative amount', () => {
    const { transactions, errors } = parsePlasmaOneCsv(
      csv(['2026-07-01 02:54:42,Card purchase,Corner Bakery,,-6.5,USD,,,,,']),
    );

    expect(errors).toHaveLength(0);
    expect(transactions).toHaveLength(1);
    expect(transactions[0]!.transactionType).toBe('spending');
    expect(transactions[0]!.amount).toBe(-6.5);
    expect(transactions[0]!.currency).toBe('USD');
    expect(transactions[0]!.merchant).toBe('Corner Bakery');
  });

  it('parses the timestamp down to YYYY-MM-DD', () => {
    const { transactions } = parsePlasmaOneCsv(
      csv(['2026-07-01 02:54:42,Card purchase,Corner Bakery,,-6.5,USD,,,,,']),
    );
    expect(transactions[0]!.date).toBe('2026-07-01');
  });

  it('strips the UTF-8 BOM so the first column is not read as "﻿date"', () => {
    const { transactions, errors } = parsePlasmaOneCsv(
      csv(['2026-07-01 02:54:42,Card purchase,Corner Bakery,,-6.5,USD,,,,,'], { bom: true }),
    );

    expect(errors).toHaveLength(0);
    expect(transactions).toHaveLength(1);
    expect(transactions[0]!.date).toBe('2026-07-01');
  });

  it('records the original currency leg on a foreign purchase, signed to match', () => {
    const { transactions } = parsePlasmaOneCsv(
      csv(['2026-07-06 04:15:40,Card purchase,Street Market,,-5.6,USD,-1456,VND,260,0.02,USD']),
    );

    const purchase = transactions.find((t) => t.transactionType === 'spending')!;
    expect(purchase.foreignCurrency).toBe('VND');
    expect(purchase.foreignAmount).toBe(-1456);
    expect(purchase.amount).toBe(-5.6);
  });

  it('emits the FX fee as a separate fee row, because amount_usd excludes it', () => {
    // fx_rate * |amount_usd| == |amount_local| exactly (260 * 5.6 == 1456),
    // which proves the 0.02 fee is charged on top rather than netted in.
    const { transactions } = parsePlasmaOneCsv(
      csv(['2026-07-06 04:15:40,Card purchase,Street Market,,-5.6,USD,-1456,VND,260,0.02,USD']),
    );

    expect(transactions).toHaveLength(2);
    const fee = transactions.find((t) => t.transactionType === 'fee')!;
    expect(fee.amount).toBe(-0.02);
    expect(fee.currency).toBe('USD');
    expect(fee.date).toBe('2026-07-06');
    expect(fee.description).toBe('FX fee — Street Market');
    expect(fee.category).toBe('Fees');
  });

  it('does not emit a fee row when the fee column is empty', () => {
    const { transactions } = parsePlasmaOneCsv(
      csv(['2026-07-01 02:54:42,Card purchase,Corner Bakery,,-6.5,USD,,,,,']),
    );
    expect(transactions.filter((t) => t.transactionType === 'fee')).toHaveLength(0);
  });

  it('classifies an inbound on-chain Receive as a transfer, not income', () => {
    const { transactions } = parsePlasmaOneCsv(
      csv([
        '2026-07-27 13:04:51,Receive,0x1111111111111111111111111111111111aBcDeF,0xabc123,300,USD,,,,,',
      ]),
    );

    expect(transactions).toHaveLength(1);
    expect(transactions[0]!.transactionType).toBe('transfer');
    expect(transactions[0]!.category).toBe('Internal Transfer');
    expect(transactions[0]!.amount).toBe(300);
  });

  it('shortens the Receive address for display but keeps it in full as merchant', () => {
    const { transactions } = parsePlasmaOneCsv(
      csv([
        '2026-07-27 13:04:51,Receive,0x1111111111111111111111111111111111aBcDeF,0xabc123,300,USD,,,,,',
      ]),
    );

    expect(transactions[0]!.description).toBe('Receive from 0x111111…aBcDeF');
    expect(transactions[0]!.merchant).toBe('0x1111111111111111111111111111111111aBcDeF');
  });

  it('classifies card cashback as income and totals it', () => {
    const { transactions, cashbackUsd } = parsePlasmaOneCsv(
      csv(['2026-07-29 18:48:52,Card cashback,Rebate · Example,,7.5,USD,,,,,']),
    );

    expect(transactions[0]!.transactionType).toBe('income');
    expect(transactions[0]!.amount).toBe(7.5);
    expect(cashbackUsd).toBeCloseTo(7.5, 2);
  });

  it('totals FX fees across the file', () => {
    const { fxFeeUsd } = parsePlasmaOneCsv(
      csv([
        '2026-07-06 04:15:40,Card purchase,Street Market,,-5.6,USD,-1456,VND,260,0.02,USD',
        '2026-07-06 09:29:15,Card purchase,Clothing Store,,-100,USD,-26000,VND,260,0.66,USD',
      ]),
    );
    expect(fxFeeUsd).toBeCloseTo(0.68, 2);
  });

  it('falls back on the amount sign for an unrecognised row type', () => {
    const { transactions } = parsePlasmaOneCsv(
      csv([
        '2026-08-01 10:00:00,Staking reward,Yield,,12.00,USD,,,,,',
        '2026-08-01 11:00:00,Account fee,Monthly charge,,-2.00,USD,,,,,',
      ]),
    );

    expect(transactions[0]!.transactionType).toBe('income');
    expect(transactions[1]!.transactionType).toBe('spending');
    // rawType is preserved so an unmapped type is still traceable.
    expect(transactions[0]!.rawType).toBe('Staking reward');
  });

  it('reports a row with an unparseable amount as an error without dropping the rest', () => {
    const { transactions, errors } = parsePlasmaOneCsv(
      csv([
        '2026-07-01 02:54:42,Card purchase,Corner Bakery,,not-a-number,USD,,,,,',
        '2026-07-02 02:54:42,Card purchase,Corner Bakery,,-1.00,USD,,,,,',
      ]),
    );

    expect(errors).toHaveLength(1);
    expect(errors[0]!.line).toBe(2);
    expect(transactions).toHaveLength(1);
    expect(transactions[0]!.date).toBe('2026-07-02');
  });
});
