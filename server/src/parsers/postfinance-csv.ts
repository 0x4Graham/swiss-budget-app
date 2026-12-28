import type { ParseResult } from './types.js';
import type { ParsedTransaction } from '../types/index.js';
import { parseAmount } from '../utils/currency.js';
import { classifyBooking, normalizeHeading, parseStatementDate, readStatementTable } from './bank-statement.js';

/**
 * PostFinance e-finance account statement, 2024 onwards: account details, the table, then a
 * disclaimer. Headings follow the customer's language and the amount headings name the currency
 * ("Gutschrift in CHF"). There is no balance and no transaction number.
 *
 * Built from published descriptions of the format, not from a real export.
 */
const DATE = ['Datum', 'Date', 'Data'].map(normalizeHeading);
const TYPE = ['Bewegungstyp', 'Type de transaction', 'Tipo di movimento', 'Booking type'].map(normalizeHeading);
// Credit card statements name this column differently, which keeps them out.
const TEXT = ['Avisierungstext', 'Texte de notification', 'Testo di avviso', 'Notification text'].map(normalizeHeading);
const CREDIT_RE = /^(?:gutschrift|crédit|accredito|credit)(?:in|en)([a-z]{3})$/;
const DEBIT_RE = /^(?:lastschrift|débit|addebito|debit)(?:in|en)([a-z]{3})$/;

interface Columns {
  date: number;
  type: number;
  text: number;
  credit: number;
  debit: number;
  currency: string;
}

function matchHeader(headings: string[]): Columns | null {
  const find = (names: string[]) => headings.findIndex((h) => names.includes(h));
  const columns = {
    date: find(DATE),
    type: find(TYPE),
    text: find(TEXT),
    credit: headings.findIndex((h) => CREDIT_RE.test(h)),
    debit: headings.findIndex((h) => DEBIT_RE.test(h)),
  };
  if (columns.date < 0 || columns.text < 0 || columns.credit < 0 || columns.debit < 0) return null;
  return { ...columns, currency: CREDIT_RE.exec(headings[columns.credit]!)![1]!.toUpperCase() };
}

export function parsePostFinanceCsv(content: string): ParseResult {
  const table = readStatementTable(content, matchHeader);
  if (!table) {
    throw new Error(
      'No PostFinance account statement found in this file. Credit card statements and exports from before 2024 are not supported.',
    );
  }
  const { columns, rows, errors } = table;
  const transactions: ParsedTransaction[] = [];

  for (const { line, cells } of rows) {
    const dateRaw = cells[columns.date] ?? '';
    const date = parseStatementDate(dateRaw);
    const debitRaw = cells[columns.debit] ?? '';
    const creditRaw = cells[columns.credit] ?? '';
    const amountRaw = debitRaw || creditRaw;

    if (!amountRaw) {
      // Without a date either, this is the disclaimer below the table.
      if (date) errors.push({ line, message: 'Missing amount' });
      continue;
    }
    if (!date) {
      errors.push({ line, message: `Invalid date: ${dateRaw || '(empty)'}`, column: 'Date', value: dateRaw });
      continue;
    }
    const parsed = parseAmount(amountRaw);
    if (isNaN(parsed)) {
      errors.push({ line, message: `Invalid amount: ${amountRaw}`, value: amountRaw });
      continue;
    }

    // Debits are printed negative inside the debit column: the column decides, not the sign.
    const amount = debitRaw ? -Math.abs(parsed) : Math.abs(parsed);
    const type = cells[columns.type] ?? '';
    const text = (cells[columns.text] ?? '').replace(/\s+/g, ' ');
    transactions.push({
      date,
      description: text || type || 'PostFinance',
      amount,
      currency: columns.currency,
      rawType: type || text,
      ...classifyBooking(amount, text),
    });
  }

  return { transactions, errors };
}
