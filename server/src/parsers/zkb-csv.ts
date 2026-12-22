import Papa from 'papaparse';
import type { ParseResult } from './types.js';
import type { ParsedTransaction } from '../types/index.js';
import { parseDotDate } from '../utils/date.js';
import { isCardBillPayment, isSelfTransfer } from '../utils/self-transfer.js';
import { parseAmount } from '../utils/currency.js';
import { isSalaryText } from '../utils/salary.js';

/**
 * ZKB exports in the language the account is set to at export time, and the
 * German and English files are structurally identical but share not a single
 * column name or booking-text keyword. Both are handled here.
 *
 * Getting this half-right is worse than failing: if only the columns were
 * translated, every German row would fall through to the direction-based
 * fallback and be typed 'spending' — turning pillar-3a payments and
 * own-account transfers into expenses and badly inflating the month.
 */
const COLUMN_ALIASES = {
  date: ['Date', 'Datum'],
  bookingText: ['Booking text', 'Buchungstext'],
  debit: ['Debit CHF', 'Belastung CHF'],
  credit: ['Credit CHF', 'Gutschrift CHF'],
  paymentPurpose: ['Payment purpose', 'Zahlungszweck'],
  details: ['Details'],
  /** Running account balance after each booking. */
  balance: ['Balance CHF', 'Saldo CHF'],
} as const;

/** First populated alias wins; '' when the column is absent or empty. */
function pick(row: Record<string, string>, aliases: readonly string[]): string {
  for (const key of aliases) {
    const v = row[key];
    if (v !== undefined && v !== '') return v;
  }
  return '';
}

/**
 * Booking-text prefixes that determine the transaction type, in both export
 * languages. Verified against a real German export (2026-08):
 *   Gutschrift Auftraggeber  ≡ Credit originator
 *   Belastung Dauerauftrag   ≡ Debit standing order
 *   Belastung Mobile Banking ≡ Debit Mobile Banking
 *   Belastung Kontoübertrag  ≡ Debit Account transfer
 *   Einkauf ZKB Visa …       ≡ Purchase ZKB Visa Debit card
 */
const PREFIXES = {
  accountTransfer: ['debit account transfer:', 'belastung kontoübertrag:', 'belastung kontouebertrag:'],
  mobileBanking: ['debit mobile banking', 'belastung mobile banking'],
  standingOrder: ['debit standing order:', 'belastung dauerauftrag:'],
  cardPurchase: ['purchase zkb visa debit card', 'einkauf zkb visa'],
  creditOriginator: ['credit originator:', 'gutschrift auftraggeber:'],
  /** Incoming own-account move — only appears in the German exports seen so far. */
  creditAccountTransfer: ['credit account transfer:', 'gutschrift kontoübertrag:', 'gutschrift kontouebertrag:'],
} as const;

function startsWithAny(text: string, prefixes: readonly string[]): boolean {
  return prefixes.some((p) => text.startsWith(p));
}

/**
 * One-off capital movements around the property purchase — the mortgage
 * drawdown and the notarised settlement payments.
 *
 * These are excluded from the import entirely. They are not income or spending
 * in any meaningful sense (a CHF 500,000 drawdown is a liability, a CHF
 * 400,000 payment to the seller buys an asset), and letting them through would
 * put large amounts of phantom "spending" into a single month and
 * distort every budget, report and insight downstream. The count of skipped
 * rows is returned so they are visibly excluded rather than silently dropped.
 */
const CAPITAL_EVENT_PATTERNS: readonly RegExp[] = [
  /\bwritten order\b/i,           // notarised settlement payments (EN)
  /\bschriftlicher auftrag\b/i,   //   …and the German export's wording
  /transfer from mortgage no\./i, // drawdown (EN)
  /überweisung von hypothek/i,    //   …(DE)
];

function isCapitalEvent(bookingText: string): boolean {
  return CAPITAL_EVENT_PATTERNS.some((re) => re.test(bookingText));
}

/**
 * Mortgage interest: "Transfer to mortgage no. 10000001".
 *
 * ZKB bills interest per mortgage contract, so the number is captured to
 * attribute the payment. Returns the contract number, or null when the line is
 * not an interest transfer.
 */
const MORTGAGE_INTEREST_RE =
  /(?:transfer to mortgage no\.|überweisung an hypothek nr\.)\s*([0-9]+)/i;

export function mortgageAccountFrom(bookingText: string): string | null {
  return bookingText.match(MORTGAGE_INTEREST_RE)?.[1] ?? null;
}

/**
 * Stockwerkeigentum (condominium) service charges — the quarterly building
 * fee, billed by the owners' association. Housing, not general spending.
 */
const BUILDING_FEE_RE = /\bstwe(g)?\b/i;

/** Cantonal/communal tax instalments: "Gemeinde …" with a tax-year reference. */
function isTaxInstalment(bookingText: string, paymentPurpose: string, details: string): boolean {
  const all = `${bookingText} ${paymentPurpose} ${details}`.toLowerCase();
  return /\bgemeinde\b/.test(all) && /(steuerjahr|steuern|tax)/.test(all);
}

/**
 * Determine the transaction type from ZKB booking text fields.
 *
 * Rules (in priority order):
 *  1. A SALARY_PATTERNS match on a credit → 'income' (salary rule, handled by caller)
 *  2. Account transfer, either direction, or paying the credit card bill → 'transfer'
 *  3. Standing order / Mobile Banking payment → 'transfer' (own account, savings),
 *     'investment' (3a) or 'spending' (rent, bills)
 *  4. ZKB Visa Debit card purchase → 'spending'
 *  5. Credit from an originator → 'income' (unless isSelfTransfer)
 *  6. Any other credit row → 'income'
 *  7. Any other debit row → 'spending'
 */
function mapZkbType(
  bookingText: string,
  details: string,
  isCredit: boolean,
): 'spending' | 'income' | 'transfer' | 'investment' {
  const text = bookingText.toLowerCase();

  // Own-account moves, in either direction.
  if (
    startsWithAny(text, PREFIXES.accountTransfer) ||
    startsWithAny(text, PREFIXES.creditAccountTransfer)
  ) {
    return 'transfer';
  }

  // The card's own statement already lists the purchases, so the bill is not spending again.
  if (!isCredit && isCardBillPayment(`${bookingText} ${details}`)) {
    return 'transfer';
  }

  // Standing orders and Mobile Banking are only the channel; the payee decides what it is.
  if (!isCredit && (startsWithAny(text, PREFIXES.standingOrder) || startsWithAny(text, PREFIXES.mobileBanking))) {
    if (isSelfTransfer(bookingText) || isSelfTransfer(details)) return 'transfer';
    const combined = (bookingText + ' ' + details).toLowerCase();
    // Savings account transfers (Sparen = savings in German)
    if (combined.includes('sparen')) return 'transfer';
    // Pillar 3a provider payments (VIAC, frankly, etc.)
    if (combined.includes('viac') || combined.includes('frankly') || combined.includes('3a')) return 'investment';
    return 'spending';
  }

  // Card purchase
  if (startsWithAny(text, PREFIXES.cardPurchase)) {
    return 'spending';
  }

  // Incoming credit from a third-party originator
  if (startsWithAny(text, PREFIXES.creditOriginator) || startsWithAny(text, PREFIXES.mobileBanking)) {
    // Could still be a self-transfer if the user is sending money to themselves
    if (isSelfTransfer(bookingText) || isSelfTransfer(details)) {
      return 'transfer';
    }
    return 'income';
  }

  // Fallback: direction drives the type
  return isCredit ? 'income' : 'spending';
}

/**
 * Strip the surrounding quotes that ZKB wraps every field value in.
 * Papa.parse already handles RFC-4180 quoting, but ZKB sometimes emits
 * extra quotes — this is a safety net for the transform step.
 */
function stripQuotes(value: string): string {
  return value.replace(/^"|"$/g, '').trim();
}

export interface ZkbParseResult extends ParseResult {
  /** Property-purchase capital movements deliberately excluded from the import. */
  skippedCapitalEvents: Array<{ date: string; description: string; amount: string }>;
  /** Account balance after the most recent booking in the file, if the export carries one. */
  closingBalance?: { date: string; balance: number };
}

/**
 * The balance after the latest booking. Each row's "Balance CHF" / "Saldo CHF"
 * is the running balance after that row, so the closing balance belongs to the
 * last booking on the latest date. ZKB exports newest-first, but the file order
 * is detected rather than assumed so an oldest-first export also works.
 */
function closingBalanceOf(
  rows: Array<{ index: number; date: string; balance: number }>,
): ZkbParseResult['closingBalance'] {
  if (rows.length === 0) return undefined;
  const newestFirst = rows[0]!.date >= rows[rows.length - 1]!.date;
  const latestDate = rows.reduce((max, r) => (r.date > max ? r.date : max), rows[0]!.date);
  const onLatest = rows.filter((r) => r.date === latestDate);
  const pick = newestFirst ? onLatest[0]! : onLatest[onLatest.length - 1]!;
  return { date: pick.date, balance: pick.balance };
}

export function parseZkbCsv(content: string): ZkbParseResult {
  const transactions: ParsedTransaction[] = [];
  const errors: Array<{ line: number; column?: string; message: string; value?: string }> = [];
  const skippedCapitalEvents: ZkbParseResult['skippedCapitalEvents'] = [];
  const balanceRows: Array<{ index: number; date: string; balance: number }> = [];

  const result = Papa.parse<Record<string, string>>(content, {
    header: true,
    delimiter: ';',
    skipEmptyLines: true,
    transformHeader: (header) => stripQuotes(header).trim(),
    transform: (value) => stripQuotes(value),
  });

  if (result.errors.length > 0) {
    for (const err of result.errors) {
      errors.push({
        line: err.row ?? 0,
        message: err.message,
      });
    }
  }

  result.data.forEach((row, index) => {
    const lineNumber = index + 2; // +1 for header, +1 for 1-based

    try {
      const dateRaw = pick(row, COLUMN_ALIASES.date);
      const bookingText = pick(row, COLUMN_ALIASES.bookingText);
      const debitRaw = pick(row, COLUMN_ALIASES.debit);
      const creditRaw = pick(row, COLUMN_ALIASES.credit);
      const paymentPurpose = pick(row, COLUMN_ALIASES.paymentPurpose);
      const details = pick(row, COLUMN_ALIASES.details);

      // Record the running balance from every dated row (capital events included —
      // they still moved the balance) before any row is filtered out below.
      const balanceRaw = pick(row, COLUMN_ALIASES.balance);
      if (dateRaw && balanceRaw) {
        const balance = parseAmount(balanceRaw);
        try {
          if (!isNaN(balance)) balanceRows.push({ index, date: parseDotDate(dateRaw), balance });
        } catch {
          // invalid date — reported by the date check below
        }
      }

      // Date is required
      if (!dateRaw) {
        errors.push({
          line: lineNumber,
          message: 'Missing date (expected a "Date" or "Datum" column)',
          column: 'Date',
        });
        return;
      }

      // At least one amount column must be populated
      if (!debitRaw && !creditRaw) {
        errors.push({ line: lineNumber, message: 'Missing amount (neither Debit CHF nor Credit CHF populated)', column: 'Debit CHF' });
        return;
      }

      // One-off property-purchase capital movements are excluded — see
      // CAPITAL_EVENT_PATTERNS. Counted, not silently dropped.
      if (isCapitalEvent(bookingText)) {
        skippedCapitalEvents.push({
          date: dateRaw,
          description: bookingText.slice(0, 80),
          amount: debitRaw ? `-${debitRaw}` : `+${creditRaw}`,
        });
        return;
      }

      // Parse date: DD.MM.YYYY → YYYY-MM-DD
      let date: string;
      try {
        date = parseDotDate(dateRaw);
      } catch {
        errors.push({
          line: lineNumber,
          message: `Invalid date format: ${dateRaw}`,
          column: 'Date',
          value: dateRaw,
        });
        return;
      }

      // Determine direction: only one of the two columns is populated per row.
      // Debit = money leaving the account (spending/transfer) → stored as negative.
      // Credit = money arriving (income/transfer) → stored as positive.
      const isCredit = creditRaw !== '';
      const rawAmountStr = isCredit ? creditRaw : debitRaw;

      const rawAmount = parseAmount(rawAmountStr);
      if (isNaN(rawAmount)) {
        errors.push({
          line: lineNumber,
          message: `Invalid amount: ${rawAmountStr}`,
          column: isCredit ? 'Credit CHF' : 'Debit CHF',
          value: rawAmountStr,
        });
        return;
      }

      const amount = isCredit ? Math.abs(rawAmount) : -Math.abs(rawAmount);

      // Determine transaction type
      let transactionType = mapZkbType(bookingText, `${details} ${paymentPurpose}`, isCredit);

      // Credits from a configured employer (SALARY_PATTERNS) are always salary.
      const isSalary = isCredit && isSalaryText(`${bookingText} ${details} ${paymentPurpose}`);

      if (isSalary) {
        transactionType = 'income';
      }

      // isSelfTransfer check on description text (covers edge cases not caught above)
      if (!isSalary && isSelfTransfer(bookingText)) {
        transactionType = 'transfer';
      }

      // Mortgage interest is a real, recurring cost and the thing the joint
      // account exists to pay — type it as such and keep the contract number so
      // it can be attributed to a tranche.
      const mortgageAccount = mortgageAccountFrom(bookingText);
      if (mortgageAccount) {
        transactionType = 'spending';
      }

      // The building fee is paid by whatever channel is convenient — eBanking
      // one quarter, Mobile Banking the next — so the payee wins over the channel.
      if (BUILDING_FEE_RE.test(bookingText)) {
        transactionType = 'spending';
      }

      // Build the parsed transaction
      const tx: ParsedTransaction = {
        date,
        // "Booking text" is the primary description; fall back to payment purpose
        description: bookingText || paymentPurpose || rawAmountStr,
        // "Details" carries the merchant/payee name for card and originator transactions
        merchant: details || undefined,
        amount,
        currency: 'CHF',
        transactionType,
        rawType: bookingText,
      };
      if (mortgageAccount) tx.mortgageAccount = mortgageAccount;

      // Attach notes from payment purpose when it adds context beyond the description
      // (stored in merchant field only if details is empty, otherwise description carries it)
      if (paymentPurpose && !details) {
        tx.merchant = paymentPurpose;
      }

      // --- Category assignment from rules ---

      // Configured employer → Salary, rule source, full confidence
      if (isSalary) {
        tx.category = 'Salary';
        tx.categorySource = 'rule';
        tx.categoryConfidence = 1.0;
      } else if (mortgageAccount) {
        tx.category = 'Mortgage Interest';
        tx.categorySource = 'rule';
        tx.categoryConfidence = 1.0;
      } else if (BUILDING_FEE_RE.test(bookingText)) {
        // Quarterly Stockwerkeigentum service charge.
        tx.category = 'Housing';
        tx.categorySource = 'rule';
        tx.categoryConfidence = 0.95;
      } else if (isTaxInstalment(bookingText, paymentPurpose, details)) {
        tx.category = 'Taxes';
        tx.categorySource = 'rule';
        tx.categoryConfidence = 0.95;
      } else if (transactionType === 'transfer') {
        tx.category = 'Internal Transfer';
        tx.categorySource = 'rule';
        tx.categoryConfidence = 0.99;
      } else if (transactionType === 'investment') {
        tx.category = 'Investments';
        tx.categorySource = 'rule';
        tx.categoryConfidence = 0.95;
      }

      transactions.push(tx);
    } catch (err) {
      errors.push({
        line: lineNumber,
        message: err instanceof Error ? err.message : 'Unknown parse error',
      });
    }
  });

  return { transactions, errors, skippedCapitalEvents, closingBalance: closingBalanceOf(balanceRows) };
}
