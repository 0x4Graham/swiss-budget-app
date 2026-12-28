import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseUbsCsv } from './ubs-csv.js';

const PREAMBLE = ['Account number:;1234 12345678.12;', 'IBAN:;CH93 0076 2011 6238 5295 7;', 'From:;2026-01-01;', 'Closing balance:;1.00;', 'Valued in:;CHF;', ''];
const EN = 'Trade date;Trade time;Booking date;Value date;Currency;Debit;Credit;Individual amount;Balance;Transaction no.;Description1;Description2;Description3;Footnotes;';
const DE = 'Abschlussdatum;Abschlusszeit;Buchungsdatum;Valutadatum;Währung;Belastung;Gutschrift;Einzelbetrag;Saldo;Transaktions-Nr.;Beschreibung1;Beschreibung2;Beschreibung3;Fussnoten;';
const parse = (header: string, ...rows: string[]) => parseUbsCsv([...PREAMBLE, header, ...rows].join('\r\n'));

afterEach(() => vi.unstubAllEnvs());

describe('parseUbsCsv', () => {
  it.each([['English', EN], ['German', DE]])('reads the %s export', (_language, header) => {
    const result = parse(
      header,
      `2026-03-12;08:00:00;2026-03-12;2026-03-12;CHF;;1'500.00;;2'363.00;T2;Muster AG;Payment;;;`,
      '2026-03-10;00:10:21;2026-03-11;2026-03-11;CHF;-137.00;;;863.00;T1;"John Doe;Weissstrasse 19; 4001 Basel; CH";Standing order;"Reference no. QRR: 00; Costs: none";;',
    );
    expect(result.errors).toEqual([]);
    expect(result.transactions).toMatchObject([
      { date: '2026-03-12', amount: 1500, transactionType: 'income', merchant: 'Muster AG' },
      { date: '2026-03-10', amount: -137, currency: 'CHF', transactionType: 'spending', merchant: 'John Doe', rawType: 'Standing order' },
    ]);
    expect(result.transactions[1]!.description).toBe('John Doe;Weissstrasse 19; 4001 Basel; CH; Standing order');
    expect(result.closingBalance).toEqual({ date: '2026-03-12', balance: 2363, currency: 'CHF' });
  });

  it('reads one signed amount column and a booking that is not booked yet', () => {
    const result = parseUbsCsv([
      "Data dell'operazione;Ora dell'operazione;Data di registrazione;Data di valuta;Moneta;Importo della transazione;Addebito/Accredito;Saldo;N. di transazione;Descrizione1;Descrizione2;Descrizione3;Note a piè di pagina",
      "2026-09-20;17:10:46;;2026-09-20;CHF;1'240.55;Accredito;1840.55;T2;Muster SA, Lugano;Bonifico;;",
      '2026-09-19;;2026-09-19;2026-09-19;CHF;-150.00;Addebito;600.00;T1;Negozio;Pagamento;;',
    ].join('\n'));
    expect(result.transactions.map((t) => [t.date, t.amount])).toEqual([['2026-09-20', 1240.55], ['2026-09-19', -150]]);
    expect(result.closingBalance).toMatchObject({ date: '2026-09-20', balance: 1840.55 });
  });

  it('counts a collective order once and reports unreadable rows', () => {
    const result = parse(
      EN,
      '2026-03-10;;2026-03-10;2026-03-10;CHF;-30.00;;;970.00;T1;Collective order;e-banking;;;',
      '2026-03-10;;2026-03-10;2026-03-10;CHF;;;-10.00;;T1;Shop A;;;;',
      '2026-03-10;;2026-03-10;2026-03-10;CHF;;;-20.00;;T1;Shop B;;;;',
      '2026-02-31;;;;CHF;-5.00;;;;T0;Shop C;;;;',
      '2026-03-09;;;;CHF;abc;;;;T0;Shop D;;;;',
    );
    expect(result.transactions.map((t) => t.amount)).toEqual([-30]);
    expect(result.errors.map((e) => [e.line, e.message])).toEqual([[11, 'Invalid date: 2026-02-31'], [12, 'Invalid amount: abc']]);
  });

  it('types salary, card bills and pillar 3a', () => {
    vi.stubEnv('SALARY_PATTERNS', 'acme\\s*ag');
    const row = (debit: string, credit: string, text: string) => `2026-03-10;;2026-03-10;2026-03-10;CHF;${debit};${credit};;;T1;${text};;;;`;
    const result = parse(EN, row('', '5000.00', 'ACME AG'), row('-800.00', '', 'Swisscard AECS GmbH'), row('-600.00', '', 'VIAC'), row('-9.00', '', 'Bahnhofstrasse 3a'));
    expect(result.transactions.map((t) => [t.transactionType, t.category])).toEqual([
      ['income', 'Salary'], ['transfer', 'Internal Transfer'], ['investment', 'Investments'], ['spending', undefined],
    ]);
  });

  it('refuses a UBS credit card statement', () => {
    expect(() => parseUbsCsv('Account number;Card number;Purchase date;Booking text;Amount;Currency;Debit;Credit;Booked\nX;Y;13.11.2026;Shop;5.00;CHF;5.00;;15.11.2026')).toThrow('Credit card');
  });
});
