import { describe, expect, it, vi } from 'vitest';

vi.mock('../db/connection.js', () => ({ db: {} }));

import { matchExpenseLines, namesMatch, parseExpenseReport, type ExpenseLine, type LedgerCandidate } from './expense-report.service.js';

const HEADER = 'Timestamp,Merchant,Amount,MCC,Category,Tag,Description,Reimbursable,"Original Currency","Original Amount",Receipt,Attendees';
const report = (...rows: string[]) => '﻿' + [HEADER, ...rows].join('\n');

const line = (v: Partial<ExpenseLine>): ExpenseLine => ({
  index: 0, date: '2026-11-20', merchant: 'Harbour Coffee', originalAmount: 21, originalCurrency: 'GBP',
  reportAmount: 26.1, category: null, description: null, ...v,
});
let id = 1;
const tx = (v: Partial<LedgerCandidate>): LedgerCandidate => ({
  id: id++, date: '2026-11-20', source: 'etherfi', merchant: 'LS Harbour Coffee', description: 'LS Harbour Coffee',
  amount: -26.5, currency: 'USD', amountChf: -22.4, foreignCurrency: 'GBP', foreignAmount: 21, isWorkRelated: false, ...v,
});

describe('parseExpenseReport', () => {
  it('reads an Expensify export, keeping the amount the merchant charged', () => {
    const { lines, errors } = parseExpenseReport(
      report('"2026-11-21 12:00:00","Harbour Coffee",30.4,0,"M&E - Internal (Individual)","On Site",Breakfast,yes,GBP,23.25,https://example.com/r,"A Person"'),
    );
    expect(errors).toEqual([]);
    expect(lines).toEqual([
      { index: 0, date: '2026-11-21', merchant: 'Harbour Coffee', originalAmount: 23.25, originalCurrency: 'GBP', reportAmount: 30.4, category: 'M&E - Internal (Individual)', description: 'Breakfast' },
    ]);
  });

  it('skips lines the company card paid and blank rows', () => {
    const { lines } = parseExpenseReport(
      report(
        '"2026-11-21 12:00:00",Hotel,400,0,Lodging,,,no,GBP,300,,',
        ',,,,,,,,,,,',
        '"2026-11-21 12:00:00",SBB,8.57,0,Travel,,,yes,CHF,7.20,,',
      ),
    );
    expect(lines.map((l) => l.merchant)).toEqual(['SBB']);
    expect(lines[0]!.index).toBe(0);
  });

  it('explains a file that is not an expense report', () => {
    expect(parseExpenseReport('Date,Text\n2026-01-01,hello').errors[0]).toMatch(/does not look like an expense report/);
  });

  it('reports a line it cannot read instead of dropping it silently', () => {
    const { lines, errors } = parseExpenseReport(report('"sometime",Uber,10,0,Travel,,,yes,GBP,8,,'));
    expect(lines).toEqual([]);
    expect(errors[0]).toMatch(/Line 2: missing date or amount \(Uber\)/);
  });
});

describe('namesMatch', () => {
  it('sees through processor prefixes and suffixes', () => {
    expect(namesMatch('Harbour Coffee', { merchant: 'LS Harbour Coffee', description: '' })).toBe(true);
    expect(namesMatch('Mapletree', { merchant: 'SUNDAY*Mapletree Central', description: '' })).toBe(true);
    expect(namesMatch('Northside Espresso', { merchant: 'SQ *NORTHSIDE ESPRESSO UK', description: '' })).toBe(true);
    expect(namesMatch('OpenAI', { merchant: 'OPENAI *CHATGPT SUBSCR', description: '' })).toBe(true);
    expect(namesMatch('Transport for London', { merchant: 'TFL TRAVEL CH', description: '' })).toBe(true);
  });
  it('does not match on generic words alone', () => {
    expect(namesMatch('Cedar Coffee', { merchant: 'LS Harbour Coffee', description: '' })).toBe(false);
    expect(namesMatch('Juniper', { merchant: 'The Old Anchor', description: '' })).toBe(false);
  });
});

describe('matchExpenseLines', () => {
  it('matches on the amount in the merchant currency and a recognisable name', () => {
    const [m] = matchExpenseLines([line({})], [tx({})]);
    expect(m).toMatchObject({ status: 'matched', transaction: { merchant: 'LS Harbour Coffee' } });
  });

  it('matches a payment made in the account currency', () => {
    const [m] = matchExpenseLines(
      [line({ merchant: 'SBB', originalCurrency: 'CHF', originalAmount: 7.2, date: '2026-11-21' })],
      [tx({ merchant: 'SBB CFF FFS', currency: 'CHF', amount: -7.2, foreignCurrency: null, foreignAmount: null, date: '2026-11-22' })],
    );
    expect(m!.status).toBe('matched');
  });

  it('gives each of two same-merchant lines its own payment, by amount', () => {
    const a = tx({ foreignAmount: 23.25, date: '2026-11-21' });
    const b = tx({ foreignAmount: 21, date: '2026-11-20' });
    const result = matchExpenseLines(
      [line({ index: 0, originalAmount: 23.25, date: '2026-11-21' }), line({ index: 1, originalAmount: 21, date: '2026-11-20' })],
      [a, b],
    );
    expect(result.map((r) => r.transaction?.id)).toEqual([a.id, b.id]);
  });

  it('never uses one payment for two lines', () => {
    const only = tx({});
    const result = matchExpenseLines([line({ index: 0 }), line({ index: 1 })], [only]);
    expect(result.map((r) => r.status)).toEqual(['matched', 'unmatched']);
  });

  it('marks an exact amount with an unrecognisable name as amount-only', () => {
    const [m] = matchExpenseLines([line({ merchant: 'juno', originalAmount: 19.4 })], [tx({ merchant: 'SumUp *J U N O', description: 'x', foreignAmount: 19.4 })]);
    expect(m!.status).toBe('amount-only');
  });

  it('offers a same-merchant payment with a different amount only as possible', () => {
    const [m] = matchExpenseLines([line({ originalAmount: 21 })], [tx({ foreignAmount: 22.9 })]);
    expect(m!.status).toBe('possible');
  });

  it('ignores a same-merchant payment that is far off in amount, or outside the date window', () => {
    expect(matchExpenseLines([line({ merchant: 'Mapletree', originalAmount: 180.5 })], [tx({ merchant: 'Mapletree', foreignAmount: 20.15 })])[0]!.status).toBe('unmatched');
    expect(matchExpenseLines([line({})], [tx({ date: '2026-12-20' })])[0]!.status).toBe('unmatched');
  });

  it('finds a recurring charge entered with the month date rather than the charge date', () => {
    const regus = { merchant: 'Regus', description: 'REGUS MANAGEMENT, ZURICH', currency: 'CHF', amount: -310, foreignCurrency: null, foreignAmount: null };
    const october = tx({ ...regus, date: '2026-10-14' });
    const november = tx({ ...regus, date: '2026-11-15' });
    const [m] = matchExpenseLines(
      [line({ merchant: 'Regus Business Centers', originalCurrency: 'CHF', originalAmount: 310, date: '2026-11-01' })],
      [october, november],
    );
    expect(m).toMatchObject({ status: 'matched', transaction: { id: november.id } }); // nearest in time
  });

  it('does not stretch the date window for an amount-only match', () => {
    const [m] = matchExpenseLines(
      [line({ merchant: 'juno', originalAmount: 19.4, date: '2026-11-01' })],
      [tx({ merchant: 'Something Else', description: 'x', foreignAmount: 19.4, date: '2026-11-15' })],
    );
    expect(m!.status).toBe('unmatched');
  });

  it('says so when the payment is already a work expense', () => {
    expect(matchExpenseLines([line({})], [tx({ isWorkRelated: true })])[0]!.status).toBe('already');
  });
});
