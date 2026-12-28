import type { ParseResult } from './types.js';
import type { ParsedTransaction } from '../types/index.js';
import { parseAmount } from '../utils/currency.js';
import {
  classifyBooking,
  normalizeHeading,
  parseStatementDate,
  readStatementTable,
  type ClosingBalance,
} from './bank-statement.js';

/**
 * UBS e-banking account statement: account details, a blank line, then the table. Headings follow
 * the customer's language, and the amount is either split into debit and credit or one signed column.
 *
 * Built from published descriptions of the format, not from a real export.
 */
const HEADINGS = {
  tradeDate: ['Trade date', 'Abschlussdatum', 'Abschluss', 'Date de transaction', "Date de l'opération", "Data dell'operazione"],
  bookingDate: ['Booking date', 'Buchungsdatum', 'Date de comptabilisation', 'Data di registrazione', 'Data di contabilizzazione'],
  currency: ['Currency', 'Ccy.', 'Währung', 'Whrg.', 'Monnaie', 'Monn.', 'Moneta', 'Mon.'],
  debit: ['Debit', 'Belastung', 'Débit', 'Addebito'],
  credit: ['Credit', 'Gutschrift', 'Crédit', 'Accredito'],
  amount: ['Transaction amount', 'Transaktionsbetrag', 'Montant de la transaction', 'Importo della transazione'],
  individualAmount: ['Individual amount', 'Einzelbetrag', 'Montant individuel', 'Importo singolo'],
  balance: ['Balance', 'Saldo', 'Solde'],
  transactionNo: ['Transaction no.', 'Transaktions-Nr.', 'N° de transaction', 'No de transaction', 'N. di transazione'],
  description1: ['Description1', 'Beschreibung1', 'Descrizione1'],
  description2: ['Description2', 'Beschreibung2', 'Descrizione2'],
  description3: ['Description3', 'Beschreibung3', 'Descrizione3'],
} as const;

type Column = keyof typeof HEADINGS;
type Columns = Record<Column, number>;

function matchHeader(headings: string[]): Columns | null {
  const columns = Object.fromEntries(
    Object.entries(HEADINGS).map(([key, names]) => {
      const wanted = names.map(normalizeHeading);
      return [key, headings.findIndex((h) => wanted.includes(h))];
    }),
  ) as Columns;
  const has = (key: Column) => columns[key] >= 0;
  // The transaction number is what tells a UBS file from another bank's.
  const recognised =
    has('transactionNo') &&
    has('currency') &&
    has('description1') &&
    (has('tradeDate') || has('bookingDate')) &&
    (has('amount') || (has('debit') && has('credit')));
  return recognised ? columns : null;
}

export interface UbsParseResult extends ParseResult {
  closingBalance?: ClosingBalance;
}

export function parseUbsCsv(content: string): UbsParseResult {
  const table = readStatementTable(content, matchHeader);
  if (!table) {
    throw new Error('No UBS account statement found in this file. Credit card statements are not supported.');
  }
  const { columns, rows, errors } = table;
  const transactions: ParsedTransaction[] = [];
  const balances: Array<ClosingBalance & { currency: string }> = [];

  for (const { line, cells } of rows) {
    const cell = (key: Column) => cells[columns[key]] ?? '';

    // The booking date is empty until the bank books the payment. The trade date is there from
    // the start and stays the same, so importing the row again later still finds the duplicate.
    const dateRaw = cell('tradeDate') || cell('bookingDate');
    const date = parseStatementDate(dateRaw);
    const debitRaw = cell('debit');
    const creditRaw = cell('credit');
    const amountRaw = debitRaw || creditRaw || cell('amount');

    if (!amountRaw) {
      // Rows with only an individual amount break down a collective order that has its own total row.
      if (date && !cell('individualAmount')) errors.push({ line, message: 'Missing amount' });
      continue;
    }
    if (!date) {
      errors.push({ line, message: `Invalid date: ${dateRaw || '(empty)'}`, column: 'Trade date', value: dateRaw });
      continue;
    }
    const parsed = parseAmount(amountRaw);
    if (isNaN(parsed)) {
      errors.push({ line, message: `Invalid amount: ${amountRaw}`, value: amountRaw });
      continue;
    }
    const currency = cell('currency').toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) {
      errors.push({ line, message: 'Missing currency', column: 'Currency', value: currency });
      continue;
    }

    // Some exports print debits as negative, others do not: the column decides, not the sign.
    const amount = debitRaw ? -Math.abs(parsed) : creditRaw ? Math.abs(parsed) : parsed;

    const balance = parseAmount(cell('balance'));
    if (!isNaN(balance)) {
      balances.push({ date: parseStatementDate(cell('bookingDate')) ?? date, balance, currency });
    }

    // Description1 is "Name; street; town", Description2 the kind of booking, Description3 references.
    const description1 = cell('description1');
    const description2 = cell('description2');
    const description3 = cell('description3');
    const parties = [description1, description2].filter(Boolean).join('; ');
    transactions.push({
      date,
      description: parties || description3 || 'UBS',
      merchant: description1.split(';')[0]!.trim() || undefined,
      amount,
      currency,
      rawType: description2 || description1,
      ...classifyBooking(amount, parties, `${parties} ${description3}`),
    });
  }

  // UBS lists the newest booking first; the order is checked in case a file runs the other way.
  const first = balances[0];
  const last = balances[balances.length - 1];
  const closingBalance = first && last ? (first.date >= last.date ? first : last) : undefined;

  return { transactions, errors, closingBalance };
}
