import Papa from 'papaparse';
import type { ParseError, ParsedTransaction } from '../types/index.js';
import { isCardBillPayment, isSelfTransfer } from '../utils/self-transfer.js';
import { isSalaryText } from '../utils/salary.js';

/** Helpers shared by the statement exports that print account details above the table. */

/** Balance after the latest booking, with its currency so it is never applied to another account. */
export interface ClosingBalance {
  date: string;
  balance: number;
  currency?: string;
}

/** Swiss banks ship both UTF-8 and Latin-1 files; Latin-1 umlauts are not valid UTF-8. */
export function decodeStatement(raw: Buffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(raw);
  } catch {
    return new TextDecoder('windows-1252').decode(raw);
  }
}

/** Compare headings without caring about case, spacing or the kind of apostrophe. */
export function normalizeHeading(heading: string): string {
  return heading.normalize('NFC').replace(/’/g, "'").replace(/\s+/g, '').toLowerCase();
}

export interface StatementTable<T> {
  /** What `matchHeader` made of the heading row. */
  columns: T;
  /** Rows above the table: account number, period, currency. */
  preamble: string[][];
  rows: Array<{ line: number; cells: string[] }>;
  errors: ParseError[];
}

/** Find the heading row, wherever it is, and return the rows below it. Null when there is none. */
export function readStatementTable<T>(
  content: string,
  matchHeader: (headings: string[]) => T | null,
): StatementTable<T> | null {
  const parsed = Papa.parse<string[]>(content, { delimiter: ';' });
  const all = parsed.data.map((cells) => cells.map((cell) => cell.trim()));

  for (let i = 0; i < all.length; i++) {
    const columns = matchHeader(all[i]!.map(normalizeHeading));
    if (!columns) continue;
    return {
      columns,
      preamble: all.slice(0, i),
      rows: all
        .slice(i + 1)
        .map((cells, offset) => ({ line: i + offset + 2, cells }))
        .filter(({ cells }) => cells.some((cell) => cell !== '')),
      errors: parsed.errors.map((err) => ({ line: (err.row ?? 0) + 1, message: err.message })),
    };
  }
  return null;
}

/** Read YYYY-MM-DD, DD.MM.YYYY or DD.MM.YY as YYYY-MM-DD. Null when it is not a real date. */
export function parseStatementDate(value: string): string | null {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const dotted = /^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/.exec(value);
  let date: string;
  if (iso) {
    date = value;
  } else if (dotted) {
    const [, day, month, year] = dotted;
    date = `${year!.length === 2 ? `20${year}` : year}-${month!.padStart(2, '0')}-${day!.padStart(2, '0')}`;
  } else {
    return null;
  }
  const check = new Date(`${date}T00:00:00Z`);
  return !isNaN(check.getTime()) && check.toISOString().slice(0, 10) === date ? date : null;
}

const PILLAR_3A_RE = /\b(viac|frankly)\b|\b(säule|vorsorge|pillar|pilier|pilastro)\s*3a\b/i;

type Classification = Pick<ParsedTransaction, 'transactionType' | 'category' | 'categorySource' | 'categoryConfidence'>;

/**
 * Type a booking from its direction and the few texts that change its meaning.
 * `parties` names who was paid; `fullText` may add references and payment purposes.
 */
export function classifyBooking(amount: number, parties: string, fullText = parties): Classification {
  const rule = (transactionType: string, category: string, categoryConfidence: number): Classification =>
    ({ transactionType, category, categorySource: 'rule', categoryConfidence });

  if (amount > 0 && isSalaryText(fullText)) return rule('income', 'Salary', 1);
  // "Virement de …" is how French statements word any payment, so on its own it does not
  // mean the money came from an own account.
  const ownAccount = isSelfTransfer(parties.replace(/\bvirement\s+(vers|de)\b/gi, ' '));
  if (ownAccount || (amount < 0 && isCardBillPayment(parties))) return rule('transfer', 'Internal Transfer', 0.99);
  if (amount < 0 && PILLAR_3A_RE.test(fullText)) return rule('investment', 'Investments', 0.95);
  return { transactionType: amount > 0 ? 'income' : 'spending' };
}
