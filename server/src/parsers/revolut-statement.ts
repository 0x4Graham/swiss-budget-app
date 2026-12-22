import Papa from 'papaparse';
import type { ParseResult } from './types.js';
import type { ParsedTransaction } from '../types/index.js';
import { isSelfTransfer } from '../utils/self-transfer.js';

/**
 * Parser for Revolut's "consolidated statement v2" CSV export.
 *
 * Unlike the flat per-transaction export (see revolut-csv.ts), this file is a
 * multi-section document. Each currency account has its own block:
 *
 *   "Personal Account (EUR)"
 *   "Transaction statement"
 *   Date,Description,Category,"Money in/out",Balance,"Tax withheld","Other taxes",Fees
 *   "May 3, 2026","...",Merchant,"-€45.00 (-41.36 CHF)","€55.00 (50.55 CHF)",...
 *   ...
 *   Total,,,"-€45.00 (-41.36 CHF)",...
 *
 * We only extract rows from the "Current Accounts Transaction Statements"
 * section (Investment / Crypto transaction sections have a different shape and
 * are out of scope here). The account currency comes from the block header;
 * the money-in/out cell holds the native amount, with the CHF equivalent in
 * parentheses for non-CHF accounts (which downstream FX conversion reproduces).
 * Since late 2026 non-CHF blocks repeat the column instead: "Money in/out" in CHF,
 * then "Money in/out" in the native currency. The last one is always native.
 */

/** True if this looks like a consolidated statement v2 rather than a flat export. */
export function isRevolutStatementV2(content: string): boolean {
  return (
    content.includes('Current Accounts Transaction Statements') ||
    /^"?Current Accounts Summaries"?/.test(content.trimStart())
  );
}

const MONTHS: Record<string, string> = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
};

const DATE_RE = /^([A-Za-z]{3,9})\s+(\d{1,2}),\s*(\d{4})$/;
const ACCOUNT_CURRENCY_RE = /\(([A-Z]{3})\)\s*$/;

/** Parse "May 1, 2026" → "2026-05-01". Throws if the format is unrecognised. */
function parseMonthDayYear(raw: string): string {
  const m = DATE_RE.exec(raw.trim());
  if (!m) throw new Error(`Unrecognised date: ${raw}`);
  const month = MONTHS[m[1]!.slice(0, 3).toLowerCase()];
  if (!month) throw new Error(`Unrecognised month: ${m[1]}`);
  return `${m[3]}-${month}-${m[2]!.padStart(2, '0')}`;
}

/**
 * Parse a money-in/out cell to a number in the account's native currency.
 * Handles "-12.00 CHF", "100.00 CHF", "-€45.00 (-41.36 CHF)", "5,000.00 ZAR".
 * The parenthetical CHF equivalent (foreign accounts) is ignored — only the
 * primary amount is used; thousands separators are commas, decimals are dots.
 */
function parseStatementAmount(raw: string): number {
  const primary = raw.split('(')[0] ?? '';
  const cleaned = primary.replace(/[^0-9.-]/g, '');
  return parseFloat(cleaned);
}

/** Map a Revolut statement category + description to an internal type. */
function mapStatementType(
  category: string,
  description: string,
  amount: number,
): 'spending' | 'income' | 'transfer' | 'investment' | 'fee' | 'refund' {
  const cat = category.trim().toLowerCase();
  const desc = description.toLowerCase();

  if (cat === 'exchange') {
    // Crypto round-ups: "Transfer to Revolut Digital Assets Europe Ltd"
    if (desc.includes('digital assets')) return 'investment';
    return 'transfer';
  }
  // Nets off spending in its category; it is not income.
  if (cat === 'refund') return 'refund';
  if (cat === 'fee' || cat === 'fees') return 'fee';
  // Deposits are top-ups from the user's own bank or card, as in the flat export.
  if (cat === 'transfer' || cat === 'deposit') return 'transfer';

  // Movements between own accounts / savings pockets / top-ups
  if (
    desc.includes('pocket') ||
    desc.startsWith('revolut bank') ||
    desc.includes('top-up') ||
    desc.includes('topup') ||
    isSelfTransfer(description)
  ) {
    return 'transfer';
  }

  return amount >= 0 ? 'income' : 'spending';
}

export function parseRevolutStatementV2(content: string): ParseResult {
  const transactions: ParsedTransaction[] = [];
  const errors: Array<{ line: number; column?: string; message: string; value?: string }> = [];

  const result = Papa.parse<string[]>(content, {
    header: false,
    delimiter: ',',
    skipEmptyLines: true,
    transform: (value) => value.trim(),
  });

  let inCurrentAccounts = false;
  let currency = 'CHF';
  let amountColumn = 3;

  result.data.forEach((row, index) => {
    const lineNumber = index + 1;
    const col0 = row[0] ?? '';

    // Section gating: only the current-accounts transaction section is in scope.
    if (col0 === 'Current Accounts Transaction Statements') {
      inCurrentAccounts = true;
      return;
    }
    if (
      col0 === 'Investment Services Transaction Statements' ||
      col0 === 'Crypto Transaction Statements'
    ) {
      inCurrentAccounts = false;
      return;
    }
    if (!inCurrentAccounts) return;

    // Account block header, e.g. "Personal Account (EUR)" / "Savings (CHF)".
    const curMatch = ACCOUNT_CURRENCY_RE.exec(col0);
    if (curMatch) {
      currency = curMatch[1]!;
      return;
    }

    // Each block has its own header; its last "Money in/out" column is the native amount.
    if (col0 === 'Date') {
      const native = row.lastIndexOf('Money in/out');
      amountColumn = native >= 0 ? native : 3;
      return;
    }

    // Only data rows start with a "Mon D, YYYY" date; skip headers/totals/separators.
    if (!DATE_RE.test(col0)) return;

    try {
      const description = row[1] ?? '';
      const category = row[2] ?? '';
      const amountRaw = row[amountColumn] ?? '';

      let date: string;
      try {
        date = parseMonthDayYear(col0);
      } catch {
        errors.push({ line: lineNumber, column: 'Date', message: `Invalid date: ${col0}`, value: col0 });
        return;
      }

      const amount = parseStatementAmount(amountRaw);
      if (isNaN(amount)) {
        errors.push({ line: lineNumber, column: 'Money in/out', message: `Invalid amount: ${amountRaw}`, value: amountRaw });
        return;
      }

      const transactionType = mapStatementType(category, description, amount);

      const tx: ParsedTransaction = {
        date,
        description: description || category,
        amount,
        currency,
        transactionType,
        rawType: category || 'Statement',
      };

      if (transactionType === 'transfer') {
        tx.category = 'Internal Transfer';
        tx.categorySource = 'rule';
        tx.categoryConfidence = 0.95;
      } else if (transactionType === 'income') {
        tx.category = 'Income';
        tx.categorySource = 'rule';
        tx.categoryConfidence = 0.85;
      } else if (transactionType === 'investment') {
        tx.category = 'Investments';
        tx.categorySource = 'rule';
        tx.categoryConfidence = 0.9;
      }

      transactions.push(tx);
    } catch (err) {
      errors.push({
        line: lineNumber,
        message: err instanceof Error ? err.message : 'Unknown parse error',
      });
    }
  });

  return { transactions, errors };
}
