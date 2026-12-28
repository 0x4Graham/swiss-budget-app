import { describe, expect, it } from 'vitest';
import { decodeStatement } from './bank-statement.js';
import { parsePostFinanceCsv } from './postfinance-csv.js';

const file = (header: string, ...rows: string[]) => [
  'Von-Datum:;01.12.2025;;;;;', 'Konto:;CH9300762011623852957;;;;;', ';;;;;;',
  header, ';;;;;;', ...rows, ';;;;;;', 'Disclaimer:;;;;;;', 'Der Inhalt dieses Dokuments wurde anhand der Filter erstellt.;;;;;;',
].join('\n');
const DE = 'Datum;Bewegungstyp;Avisierungstext;Gutschrift in CHF;Lastschrift in CHF;Label;Kategorie';

describe('parsePostFinanceCsv', () => {
  it.each([
    ['German', DE],
    ['French', 'Date;Type de transaction;Texte de notification;Crédit en CHF;Débit en CHF;Label;Catégorie'],
    ['Italian', 'Data;Tipo di movimento;Testo di avviso;Accredito in CHF;Addebito in CHF;Tag;Categoria'],
    ['English', 'Date;Booking type;Notification text;Credit in CHF;Debit in CHF;Tag;Category'],
  ])('reads the %s export', (_language, header) => {
    const result = parsePostFinanceCsv(file(header, '15.12.2025;Buchung;Miete Dezember;;-1450;;Wohnen', "05.12.2025;Buchung;Muster AG;1'200.00;;;"));
    expect(result.errors).toEqual([]);
    expect(result.transactions).toEqual([
      { date: '2025-12-15', description: 'Miete Dezember', amount: -1450, currency: 'CHF', rawType: 'Buchung', transactionType: 'spending' },
      { date: '2025-12-05', description: 'Muster AG', amount: 1200, currency: 'CHF', rawType: 'Buchung', transactionType: 'income' },
    ]);
  });

  it('takes the currency from the amount headings', () => {
    const result = parsePostFinanceCsv(file(DE.replaceAll('CHF', 'EUR'), '15.12.2025;Buchung;Shop;;-10;;'));
    expect(result.transactions[0]?.currency).toBe('EUR');
  });

  it('does not treat every "Virement de" as an own-account transfer', () => {
    const result = parsePostFinanceCsv(file(DE, '15.12.2025;Buchung;Virement de Muster SA;500;;;'));
    expect(result.transactions[0]?.transactionType).toBe('income');
  });

  it('reports rows it cannot read', () => {
    const result = parsePostFinanceCsv(file(DE, '15.13.2025;Buchung;Shop;;-10;;', '15.12.2025;Buchung;Shop;;;;'));
    expect(result.transactions).toEqual([]);
    expect(result.errors.map((e) => e.message)).toEqual(['Invalid date: 15.13.2025', 'Missing amount']);
  });

  it('refuses a credit card statement', () => {
    expect(() => parsePostFinanceCsv('Rechnungsperiode;Buchungsdatum;Einkaufsdatum;Buchungsdetails;Gutschrift in CHF;Lastschrift in CHF\nx;31.10.2026;28.10.2026;Shop;;-45.9')).toThrow('Credit card');
  });
});

it('decodes UTF-8 with a byte order mark and Latin-1', () => {
  expect(decodeStatement(Buffer.from('\ufeffWährung', 'utf-8'))).toBe('Währung');
  expect(decodeStatement(Buffer.from('Währung', 'latin1'))).toBe('Währung');
});
