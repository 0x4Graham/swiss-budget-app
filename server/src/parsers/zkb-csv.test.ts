import { describe, it, expect } from 'vitest';
import { parseZkbCsv } from './zkb-csv.js';

const EN_HEADER = '"Date";"Booking text";"Curr";"Amount details";"ZKB reference";"Reference number";"Debit CHF";"Credit CHF";"Value date";"Balance CHF";"Payment purpose";"Details"';
const DE_HEADER = '"Datum";"Buchungstext";"Whg";"Betrag Detail";"ZKB-Referenz";"Referenznummer";"Belastung CHF";"Gutschrift CHF";"Valuta";"Saldo CHF";"Zahlungszweck";"Details"';

const row = (date: string, text: string, debit: string, credit: string, balance: string) =>
  `"${date}";"${text}";"";"";"Z1";"";"${debit}";"${credit}";"${date}";"${balance}";"";""`;

describe('parseZkbCsv closing balance', () => {
  it('takes the top row of a newest-first English export', () => {
    const csv = [
      EN_HEADER,
      row('27.02.2026', 'Debit Standing order: Rent', '500.00', '', '4000.00'),
      row('27.02.2026', 'Purchase ZKB Visa Debit card: Coop', '20.00', '', '4500.00'),
      row('20.02.2026', 'Credit originator: Someone', '', '1000.00', '4520.00'),
    ].join('\n');
    expect(parseZkbCsv(csv).closingBalance).toEqual({ date: '2026-02-27', balance: 4000 });
  });

  it('takes the last row of an oldest-first German export', () => {
    const csv = [
      DE_HEADER,
      row('01.07.2026', 'Gutschrift Auftraggeber: Jemand', '', '500.00', '1500.00'),
      row('24.07.2026', 'Belastung Mobile Banking: Max Muster', '100.00', '', '1400.00'),
      row('24.07.2026', 'Belastung Mobile Banking: Max Muster', '400.00', '', '1000.00'),
    ].join('\n');
    expect(parseZkbCsv(csv).closingBalance).toEqual({ date: '2026-07-24', balance: 1000 });
  });

  it('still reads the balance from an excluded capital-event row', () => {
    const csv = [
      EN_HEADER,
      row('15.01.2026', 'Debit written order: Notary', '100000.00', '', '1200.00'),
      row('10.01.2026', 'Credit originator: Someone', '', '1000.00', '101200.00'),
    ].join('\n');
    const result = parseZkbCsv(csv);
    expect(result.skippedCapitalEvents).toHaveLength(1);
    expect(result.closingBalance).toEqual({ date: '2026-01-15', balance: 1200 });
  });

  it('returns no balance when the export has none', () => {
    const csv = [
      '"Date";"Booking text";"Debit CHF";"Credit CHF"',
      '"27.02.2026";"Purchase ZKB Visa Debit card: Coop";"20.00";""',
    ].join('\n');
    expect(parseZkbCsv(csv).closingBalance).toBeUndefined();
  });
});

describe('parseZkbCsv transaction types', () => {
  const typeOf = (text: string, debit: string, credit = '') =>
    parseZkbCsv([EN_HEADER, row('10.02.2026', text, debit, credit, '1000.00')].join('\n')).transactions[0];

  it('counts a Mobile Banking payment to someone else as spending', () => {
    expect(typeOf('Debit Mobile Banking: Garage Muster AG', '1,250.50')).toMatchObject({ transactionType: 'spending', amount: -1250.5 });
  });

  it('does not count paying the credit card bill as spending', () => {
    expect(typeOf('Debit eBill: Swisscard AECS GmbH', '850.00')?.transactionType).toBe('transfer');
  });
});
