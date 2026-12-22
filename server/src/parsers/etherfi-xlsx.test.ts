import { describe, expect, it } from 'vitest';
import { parseEtherfi, parseEtherfiCsv } from './etherfi-xlsx.js';

const HEADER =
  'timestamp,type,description,status,amount,currency,card,card holder name,original amount,original currency,cashback earned,cashback currency,category,spending mode,transaction id';
const csv = (...lines: string[]) => [HEADER, ...lines].join('\n');
const one = (line: string) => parseEtherfiCsv(csv(line)).transactions[0]!;

describe('parseEtherfiCsv (export format since Nov 2026)', () => {
  it('reads a cleared card payment as spending with its foreign leg and MCC category', () => {
    expect(
      one('2026-11-27 18:11:36 UTC,card_spend,EXAMPLE DINER A     ,CLEARED,80.5,USD,1234,TEST HOLDER,1500,ZAR,2.41,USD,Eating Places and Restaurants,Direct Pay,id-1'),
    ).toEqual({
      date: '2026-11-27',
      description: 'EXAMPLE DINER A',
      merchant: 'EXAMPLE DINER A',
      amount: -80.5,
      currency: 'USD',
      transactionType: 'spending',
      rawType: 'card_spend',
      category: 'Dining Out',
      categorySource: 'etherfi',
      categoryConfidence: 0.9,
      foreignCurrency: 'ZAR',
      foreignAmount: 1500,
      cardNumber: '1234',
    });
  });

  it('maps categories that now carry an MCC code prefix', () => {
    expect(one('2026-11-30 18:12:34 UTC,card_spend,SOME.AI,CLEARED,18,USD,1234,X,18,USD,0.54,USD,5734 - Computer Software Stores,Direct Pay,id')).toMatchObject({
      category: 'Subscriptions',
      amount: -18,
    });
  });

  it('imports a pending authorisation and reports it', () => {
    const result = parseEtherfiCsv(csv('2026-11-30 18:12:34 UTC,card_spend,SOME.AI,PENDING,18,USD,1234,X,18,USD,0.54,USD,,Direct Pay,id'));
    expect(result.transactions).toHaveLength(1);
    expect(result.pending).toBe(1);
  });

  it('treats a card refund as a refund, not income', () => {
    expect(one('2026-11-26 10:41:42 UTC,card_refund,Car Hire X,CLEARED,-110.109978,USD,1234,X,-100.5,EUR,0,,SIXT Car Rental,,id')).toMatchObject({
      amount: 110.109978,
      transactionType: 'refund',
      category: 'Transport',
      foreignCurrency: 'EUR',
      foreignAmount: 100.5,
    });
  });

  it('counts the membership fee as spending', () => {
    expect(one('2026-11-09 14:17:56 UTC,membership_purchase,USDC,,199.00,USD,,,199,USDC,,,,,id')).toMatchObject({
      amount: -199,
      transactionType: 'spending',
      category: 'Memberships',
      merchant: 'ether.fi membership',
      description: 'ether.fi membership',
    });
  });

  it.each([
    ['topup', '2026-11-26 16:00:17 UTC,topup,USDC,,300,USD,,,300,USDC,,,,,id'],
    ['swap', '2026-11-26 15:11:11 UTC,swap,USDT,executed,500.25,USD,,,500.25,USDT,,,,,id'],
    ['completed_withdrawal', '2026-11-26 15:33:05 UTC,completed_withdrawal,ZCHF,,1.2,USD,,,1,ZCHF,,,,,id'],
    ['chf_onramp', '2026-11-20 14:13:40 UTC,chf_onramp,chf_onramp,completed,590.1,USD,,,500,CHF,,,,,id'],
    ['cashback_claim', '2026-11-29 13:45:00 UTC,cashback_claim,ETHFI,,8.5,USD,,,18,ETHFI,8.5,USD,,,id'],
    ['some_future_type', '2026-11-29 13:45:00 UTC,some_future_type,THING,,5,USD,,,5,USD,,,,,id'],
  ])('keeps %s out of spending', (type, line) => {
    expect(one(line)).toMatchObject({ transactionType: 'transfer', category: 'Internal Transfer', rawType: type });
  });

  it('uses the fiat leg when an on-ramp has no settled USD amount', () => {
    const result = parseEtherfiCsv(csv('2026-11-12 11:12:48 UTC,due_on_ramp,NOTPROVIDED,COMPLETED,,USD,,,500,eur,,,,,id'));
    expect(result.errors).toEqual([]);
    expect(result.transactions[0]).toMatchObject({ amount: -500, currency: 'EUR', transactionType: 'transfer' });
  });

  it('still rejects a card row without an amount', () => {
    const result = parseEtherfiCsv(csv('2026-11-12 11:12:48 UTC,card_spend,SHOP,CLEARED,,USD,1234,X,10,EUR,,,,,id'));
    expect(result.transactions).toEqual([]);
    expect(result.errors[0]).toMatchObject({ line: 2, column: 'amount' });
  });

  it('skips declined and cancelled authorisations and reports them', () => {
    const result = parseEtherfiCsv(
      csv(
        '2026-11-01 10:00:00 UTC,card_spend,A,DECLINED,5,USD,1234,X,5,USD,,,,,id',
        '2026-11-01 10:00:00 UTC,card_spend,B,CANCELLED,5,USD,1234,X,5,USD,,,,,id',
      ),
    );
    expect(result.transactions).toEqual([]);
    expect(result.skipped).toEqual({ declined: 1, cancelled: 1 });
  });

  it('sums cashback from card rows only, so a claim does not double it', () => {
    const result = parseEtherfiCsv(
      csv(
        '2026-11-27 18:11:36 UTC,card_spend,A,CLEARED,80.5,USD,1234,X,80.5,USD,2.41,USD,,Direct Pay,id',
        '2026-11-26 15:10:21 UTC,card_spend,B,CLEARED,25.1,USD,1234,X,25.1,USD,0.75,USD,,Direct Pay,id',
        '2026-11-29 13:45:00 UTC,cashback_claim,ETHFI,,3.16,USD,,,7.1,ETHFI,3.16,USD,,,id',
      ),
    );
    expect(result.cashbackUsd).toBe(3.16);
  });

  it('tolerates a BOM, CRLF line endings and trailing blank lines', () => {
    const content = '﻿' + csv('2026-11-26 15:10:21 UTC,card_spend,B,CLEARED,25.1,USD,1234,X,25.1,USD,0.75,USD,,Direct Pay,id').replace(/\n/g, '\r\n') + '\r\n\r\n';
    expect(parseEtherfiCsv(content).transactions).toHaveLength(1);
  });

  it('explains a file that is not an ether.fi export', () => {
    const result = parseEtherfiCsv('Date,Amount\n2026-01-01,5');
    expect(result.transactions).toEqual([]);
    expect(result.errors[0]!.message).toMatch(/header row/);
  });
});

describe('parseEtherfi', () => {
  it('routes plain text to the CSV reader', () => {
    const buffer = Buffer.from(csv('2026-11-26 15:10:21 UTC,card_spend,B,CLEARED,25.1,USD,1234,X,25.1,USD,0.75,USD,,Direct Pay,id'));
    expect(parseEtherfi(buffer).transactions).toHaveLength(1);
  });

  it('routes a zip container to the XLSX reader', () => {
    const result = parseEtherfi(Buffer.from('PK\u0003\u0004 not really a workbook'));
    expect(result.errors[0]!.message).toMatch(/XLSX/);
  });
});
