/**
 * Expense reports → work-expense flags.
 *
 * An expense report (Expensify CSV export) lists what the employer repays. Each line is matched
 * to the card payment behind it so that payment can be flagged work-related and drop out of
 * personal spending — instead of hunting for a dozen small payments by hand after a trip.
 *
 * Matching is on the amount in the currency the merchant charged (the one figure the report
 * and the card statement share), within a few days of the receipt date (three weeks when the
 * merchant name agrees too); the merchant name
 * ranks candidates and tells a confident match from an amount-only one. Nothing is written
 * until the caller applies the matches it accepts.
 */
import Papa from 'papaparse';
import { and, eq, gte, inArray, lte } from 'drizzle-orm';
import { db } from '../db/connection.js';
import * as schema from '../db/schema.js';

export interface ExpenseLine {
  /** Position in the report, 0-based. */
  index: number;
  date: string;
  merchant: string;
  /** Amount and currency the merchant charged. */
  originalAmount: number;
  originalCurrency: string;
  /** Amount in the report's own currency, as the employer repays it. */
  reportAmount: number | null;
  category: string | null;
  description: string | null;
}

export interface LedgerCandidate {
  id: number;
  date: string;
  source: string;
  merchant: string | null;
  description: string;
  amount: number;
  currency: string;
  amountChf: number | null;
  foreignCurrency: string | null;
  foreignAmount: number | null;
  isWorkRelated: boolean | null;
}

export type MatchStatus =
  /** Same amount and a recognisable merchant: safe to flag. */
  | 'matched'
  /** Same amount, merchant name not recognisable (payment processors, abbreviations). */
  | 'amount-only'
  /** Same merchant and date but a different amount (tip, split bill): needs a look. */
  | 'possible'
  /** The payment is already flagged as a work expense. */
  | 'already'
  /** No card payment found — usually a statement that is not imported yet. */
  | 'unmatched';

export interface ExpenseMatch {
  line: ExpenseLine;
  status: MatchStatus;
  transaction: LedgerCandidate | null;
}

export interface ExpenseReportPreview {
  lines: ExpenseMatch[];
  counts: Record<MatchStatus, number>;
  /** Sum of the report's own-currency amounts, when the report has them. */
  reportTotal: number | null;
  errors: string[];
}

/** Card payments post up to a few days after the receipt, occasionally a day before (time zones). */
const DAYS_BEFORE = 2;
const DAYS_AFTER = 5;
/**
 * Recurring costs (coworking, subscriptions) are often entered on a report with the month's
 * date rather than the charge date. When both the amount and the merchant agree, the date
 * may be this far off in either direction.
 */
const DAYS_WHEN_CERTAIN = 21;

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function dayDiff(a: string, b: string): number {
  return Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);
}

function toNumber(raw: string | undefined): number | null {
  if (raw == null || raw.trim() === '') return null;
  const n = Number(raw.replace(/[',\s]/g, ''));
  return Number.isFinite(n) ? n : null;
}

export function parseExpenseReport(content: string): { lines: ExpenseLine[]; errors: string[] } {
  const parsed = Papa.parse<string[]>(content.replace(/^\uFEFF/, ''), { skipEmptyLines: true });
  const rows = parsed.data;
  const header = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
  const col = (name: string) => header.indexOf(name);
  const iDate = col('timestamp') >= 0 ? col('timestamp') : col('date');
  const iMerchant = col('merchant');
  const iAmount = col('amount');
  const iOrigAmount = col('original amount');
  const iOrigCurrency = col('original currency');
  const iCategory = col('category');
  const iDescription = col('description') >= 0 ? col('description') : col('comment');
  const iReimbursable = col('reimbursable');

  if (iDate < 0 || iMerchant < 0 || (iAmount < 0 && iOrigAmount < 0)) {
    return {
      lines: [],
      errors: ['This does not look like an expense report: expected columns Timestamp, Merchant and Amount (Expensify CSV export).'],
    };
  }

  const lines: ExpenseLine[] = [];
  const errors: string[] = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r]!;
    const merchant = (row[iMerchant] ?? '').trim();
    const date = /^(\d{4}-\d{2}-\d{2})/.exec((row[iDate] ?? '').trim())?.[1];
    const reportAmount = toNumber(row[iAmount]);
    const originalAmount = toNumber(row[iOrigAmount]) ?? reportAmount;
    if (!merchant && originalAmount == null) continue; // totals / blank rows
    if (!date || originalAmount == null) {
      errors.push(`Line ${r + 1}: missing date or amount (${merchant || 'no merchant'})`);
      continue;
    }
    // Out-of-pocket lines only: a non-reimbursable line was paid by the company card.
    if (iReimbursable >= 0 && /^(no|false|0)$/i.test((row[iReimbursable] ?? '').trim())) continue;
    lines.push({
      index: lines.length,
      date,
      merchant,
      originalAmount: Math.abs(originalAmount),
      originalCurrency: ((iOrigCurrency >= 0 ? row[iOrigCurrency] : '') || 'CHF').trim().toUpperCase(),
      reportAmount: reportAmount != null ? Math.abs(reportAmount) : null,
      category: iCategory >= 0 ? (row[iCategory] ?? '').trim() || null : null,
      description: iDescription >= 0 ? (row[iDescription] ?? '').trim() || null : null,
    });
  }
  return { lines, errors };
}

/** Words that identify a merchant: card statements add processors and places around them. */
function nameTokens(text: string): string[] {
  const NOISE = new Set(['the', 'and', 'ltd', 'limited', 'gmbh', 'coffee', 'cafe', 'restaurant', 'london', 'zurich', 'for']);
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((t) => t.length >= 3 && !NOISE.has(t));
}

export function namesMatch(reportMerchant: string, candidate: Pick<LedgerCandidate, 'merchant' | 'description'>): boolean {
  const wanted = nameTokens(reportMerchant);
  if (wanted.length === 0) return false;
  const haystack = nameTokens(`${candidate.merchant ?? ''} ${candidate.description}`);
  const joined = haystack.join('');
  // "Transport for London" ↔ "TFL TRAVEL CH": initials of the full name.
  const initials = reportMerchant.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map((w) => w[0]).join('');
  return (
    wanted.some((w) => haystack.some((h) => h.startsWith(w) || w.startsWith(h)) || joined.includes(w)) ||
    (initials.length >= 3 && haystack.includes(initials))
  );
}

/** The amount a ledger row was charged in `currency`, or null when the row has no leg in it. */
function amountIn(candidate: LedgerCandidate, currency: string): number | null {
  if (candidate.foreignCurrency?.toUpperCase() === currency && candidate.foreignAmount != null) return Math.abs(candidate.foreignAmount);
  if (candidate.currency.toUpperCase() === currency) return Math.abs(candidate.amount);
  return null;
}

/** Pure matching: every ledger row is used for at most one report line, best pairs first. */
export function matchExpenseLines(lines: ExpenseLine[], candidates: LedgerCandidate[]): ExpenseMatch[] {
  interface Pair { line: ExpenseLine; tx: LedgerCandidate; exact: boolean; named: boolean; score: number }
  const pairs: Pair[] = [];
  for (const line of lines) {
    for (const tx of candidates) {
      const gap = dayDiff(tx.date, line.date);
      if (Math.abs(gap) > DAYS_WHEN_CERTAIN) continue;
      const charged = amountIn(tx, line.originalCurrency);
      if (charged == null) continue;
      const tolerance = Math.max(0.02, line.originalAmount * 0.005);
      const exact = Math.abs(charged - line.originalAmount) <= tolerance;
      const named = namesMatch(line.merchant, tx);
      const inUsualWindow = gap >= -DAYS_BEFORE && gap <= DAYS_AFTER;
      if (!inUsualWindow && !(exact && named)) continue;
      // A different amount is only worth showing when the merchant is right and it is close in time and size.
      const near = named && Math.abs(gap) <= 2 && Math.abs(charged - line.originalAmount) <= line.originalAmount * 0.2;
      if (!exact && !near) continue;
      pairs.push({ line, tx, exact, named, score: (exact ? 10 : 0) + (named ? 4 : 0) + (1 - Math.abs(gap) / (DAYS_WHEN_CERTAIN + 1)) });
    }
  }
  pairs.sort((a, b) => b.score - a.score);

  const byLine = new Map<number, Pair>();
  const usedTx = new Set<number>();
  for (const pair of pairs) {
    if (byLine.has(pair.line.index) || usedTx.has(pair.tx.id)) continue;
    byLine.set(pair.line.index, pair);
    usedTx.add(pair.tx.id);
  }

  return lines.map((line) => {
    const pair = byLine.get(line.index);
    if (!pair) return { line, status: 'unmatched', transaction: null };
    const status: MatchStatus = pair.tx.isWorkRelated ? 'already' : !pair.exact ? 'possible' : pair.named ? 'matched' : 'amount-only';
    return { line, status, transaction: pair.tx };
  });
}

export async function previewExpenseReport(content: string): Promise<ExpenseReportPreview> {
  const { lines, errors } = parseExpenseReport(content);
  const counts: Record<MatchStatus, number> = { matched: 0, 'amount-only': 0, possible: 0, already: 0, unmatched: 0 };
  if (lines.length === 0) return { lines: [], counts, reportTotal: null, errors };

  const dates = lines.map((l) => l.date).sort();
  const candidates = await db
    .select({
      id: schema.transactions.id,
      date: schema.transactions.date,
      source: schema.transactions.source,
      merchant: schema.transactions.merchant,
      description: schema.transactions.description,
      amount: schema.transactions.amount,
      currency: schema.transactions.currency,
      amountChf: schema.transactions.amountChf,
      foreignCurrency: schema.transactions.foreignCurrency,
      foreignAmount: schema.transactions.foreignAmount,
      isWorkRelated: schema.transactions.isWorkRelated,
    })
    .from(schema.transactions)
    .where(
      and(
        eq(schema.transactions.transactionType, 'spending'),
        eq(schema.transactions.isDuplicate, false),
        gte(schema.transactions.date, addDays(dates[0]!, -DAYS_WHEN_CERTAIN)),
        lte(schema.transactions.date, addDays(dates[dates.length - 1]!, DAYS_WHEN_CERTAIN)),
      ),
    );

  const matches = matchExpenseLines(lines, candidates);
  for (const m of matches) counts[m.status]++;
  const withAmount = lines.filter((l) => l.reportAmount != null);
  return {
    lines: matches,
    counts,
    reportTotal: withAmount.length === lines.length ? Math.round(withAmount.reduce((s, l) => s + l.reportAmount!, 0) * 100) / 100 : null,
    errors,
  };
}

/** Flag the accepted payments as work expenses. Returns how many rows changed. */
export async function applyExpenseMatches(transactionIds: number[]): Promise<number> {
  if (transactionIds.length === 0) return 0;
  const updated = await db
    .update(schema.transactions)
    .set({ isWorkRelated: true })
    .where(and(inArray(schema.transactions.id, transactionIds), eq(schema.transactions.isWorkRelated, false)))
    .returning({ id: schema.transactions.id });
  return updated.length;
}
