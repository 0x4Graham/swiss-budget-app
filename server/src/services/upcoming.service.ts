/**
 * What is coming: recurring payments and income expected in the next few weeks.
 *
 * Recurrence is read from the ledger itself rather than from a hand-kept list: a payee that
 * was paid about the same amount at a steady monthly, quarterly or yearly rhythm is expected
 * again one period after its last payment. That covers standing orders, insurance, tax
 * instalments, pension contributions and subscriptions alike, and salary on the income side.
 *
 * Day-to-day merchants (many payments a month, varying amounts) are not bills and are left
 * to the budget's pace view.
 */
import { and, eq, gte, inArray } from 'drizzle-orm';
import { db } from '../db/connection.js';
import * as schema from '../db/schema.js';
import { merchantKey } from './merchant-memory.js';

export type Cadence = 'monthly' | 'quarterly' | 'yearly';

export interface LedgerEvent {
  date: string;
  merchant: string | null;
  description: string;
  /** Signed CHF amount as booked (negative = money out). */
  amountChf: number;
  category: string | null;
  transactionType: string;
  accountId: number | null;
  /** Share of the row the owner bears (joint account or per-row split). */
  share: number;
}

export interface Recurring {
  key: string;
  name: string;
  category: string | null;
  direction: 'out' | 'in';
  cadence: Cadence;
  /** Typical amount in CHF, positive. */
  amount: number;
  /** The owner's part of `amount`. */
  personalAmount: number;
  lastDate: string;
  nextDate: string;
  accountId: number | null;
  /** Payments the pattern is based on. */
  occurrences: number;
}

export interface UpcomingItem extends Recurring {
  /** Days from today; negative = expected already but not seen. */
  dueInDays: number;
}

export interface UpcomingAccount {
  accountId: number | null;
  name: string;
  /** Stored balance in the account currency's CHF value, when known. */
  balanceChf: number | null;
  balanceAsOf: string | null;
  due: number;
}

export interface Upcoming {
  days: number;
  bills: UpcomingItem[];
  income: UpcomingItem[];
  totals: { billsDue: number; billsPersonal: number; incomeExpected: number };
  accounts: UpcomingAccount[];
}

const PERIOD_DAYS: Record<Cadence, number> = { monthly: 30.4, quarterly: 91.3, yearly: 365.25 };
const PERIOD_MONTHS: Record<Cadence, number> = { monthly: 1, quarterly: 3, yearly: 12 };
/** Median gap between payments that counts as each cadence. */
const GAP_RANGE: Record<Cadence, [number, number]> = { monthly: [26, 35], quarterly: [80, 100], yearly: [335, 395] };
const MIN_OCCURRENCES: Record<Cadence, number> = { monthly: 3, quarterly: 3, yearly: 2 };
/** Below this a recurring payment is not worth planning around. */
const MIN_AMOUNT_CHF = 15;
/** From this size, two like payments one period apart already make a pattern. */
const LARGE_AMOUNT_CHF = 1000;
const HISTORY_MONTHS = 26;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function dayDiff(a: string, b: string): number {
  return Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);
}

/** Same day of the month `months` later, clamped to the month's length (31 Jan → 28 Feb). */
export function addMonthsClamped(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const index = y * 12 + (m - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

function toIso(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/**
 * Recurring payees in a set of ledger events. Pure: `today` decides which patterns are
 * still alive (a payee that has missed more than one and a half periods has stopped).
 */
export function detectRecurring(events: LedgerEvent[], today: string): Recurring[] {
  const groups = new Map<string, LedgerEvent[]>();
  for (const e of events) {
    if (e.amountChf === 0) continue;
    const key = `${e.amountChf < 0 ? 'out' : 'in'}|${merchantKey(e.merchant, e.description)}`;
    const list = groups.get(key);
    if (list) list.push(e);
    else groups.set(key, [e]);
  }

  const out: Recurring[] = [];
  for (const [merchant, all] of groups) {
    // One payee can carry several bills (two insurance policies, a base fee and extras), so
    // payments are first split into groups of like amount and each group is judged on its own.
    const clusters: LedgerEvent[][] = [];
    for (const e of [...all].sort((a, b) => Math.abs(a.amountChf) - Math.abs(b.amountChf))) {
      const cluster = clusters[clusters.length - 1];
      const anchor = cluster ? Math.abs(cluster[0]!.amountChf) : 0;
      const size = Math.abs(e.amountChf);
      if (cluster && size - anchor <= Math.max(3, anchor * 0.08)) cluster.push(e);
      else clusters.push([e]);
    }

    clusters.forEach((cluster, clusterIndex) => {
      cluster.sort((a, b) => a.date.localeCompare(b.date));
      // Rows of like amount on one day are one payment split across lines.
      const payments: Array<{ date: string; amount: number; last: LedgerEvent }> = [];
      for (const e of cluster) {
        const prev = payments[payments.length - 1];
        if (prev && prev.date === e.date) {
          prev.amount += Math.abs(e.amountChf);
          prev.last = e;
        } else payments.push({ date: e.date, amount: Math.abs(e.amountChf), last: e });
      }
      if (payments.length < 2) return;

      const amount = median(payments.slice(-4).map((p) => p.amount));
      if (amount < MIN_AMOUNT_CHF) return;

      const gaps = payments.slice(1).map((p, i) => dayDiff(p.date, payments[i]!.date));
      const typicalGap = median(gaps);
      const cadence = (Object.keys(GAP_RANGE) as Cadence[]).find((c) => typicalGap >= GAP_RANGE[c][0] && typicalGap <= GAP_RANGE[c][1]);
      if (!cadence) return;
      // Two like payments a period apart are enough when they are large: nobody pays the same
      // four-figure sum twice by coincidence. Small ones need a longer run.
      const needed = amount >= LARGE_AMOUNT_CHF ? 2 : MIN_OCCURRENCES[cadence];
      if (payments.length < needed) return;

      // Steady rhythm: most gaps close to the typical one. A merchant visited "about monthly" by chance fails this.
      const regular = gaps.filter((g) => Math.abs(g - typicalGap) <= Math.max(5, typicalGap * 0.15)).length;
      if (regular / gaps.length < 0.7) return;

      const last = payments[payments.length - 1]!;
      if (dayDiff(today, last.date) > PERIOD_DAYS[cadence] * 1.5) return; // stopped

      const event = last.last;
      out.push({
        key: `${merchant}|${clusterIndex}`,
        name: (event.merchant?.trim() || event.description).split(',')[0]!.replace(/\s+/g, ' ').trim().slice(0, 40),
        category: event.category,
        direction: event.amountChf < 0 ? 'out' : 'in',
        cadence,
        amount: Math.round(amount * 100) / 100,
        personalAmount: Math.round(amount * event.share * 100) / 100,
        lastDate: last.date,
        nextDate: addMonthsClamped(last.date, PERIOD_MONTHS[cadence]),
        accountId: event.accountId,
        occurrences: payments.length,
      });
    });
  }
  return out;
}

/** Recurring bills and income expected within `days` (plus anything overdue by up to a week). */
export async function getUpcoming(days = 30, now: Date = new Date()): Promise<Upcoming> {
  const today = toIso(now);
  const accounts = await db.select().from(schema.accounts);
  const accountById = new Map(accounts.map((a) => [a.id, a]));

  const rows = await db
    .select()
    .from(schema.transactions)
    .where(
      and(
        gte(schema.transactions.date, addMonthsClamped(today, -HISTORY_MONTHS)),
        eq(schema.transactions.isDuplicate, false),
        // Investments cover standing orders into pension and brokerage accounts: money that leaves on schedule.
        inArray(schema.transactions.transactionType, ['spending', 'income', 'investment']),
      ),
    );

  const events: LedgerEvent[] = rows
    // Trades inside a brokerage account are not cash leaving a bank account on a schedule.
    .filter((r) => !(r.transactionType === 'investment' && r.amount > 0))
    .filter((r) => !(r.transactionType === 'income' && r.amount < 0))
    .map((r) => ({
      date: r.date,
      merchant: r.merchant,
      description: r.description,
      amountChf: r.amountChf ?? r.amount,
      category: r.category,
      transactionType: r.transactionType ?? 'spending',
      accountId: r.accountId,
      share: r.personalShare ?? (r.accountId != null ? accountById.get(r.accountId)?.personalShare ?? 1 : 1),
    }));

  const items: UpcomingItem[] = detectRecurring(events, today)
    .map((r) => ({ ...r, dueInDays: dayDiff(r.nextDate, today) }))
    .filter((r) => r.dueInDays <= days && r.dueInDays >= -7)
    .sort((a, b) => a.nextDate.localeCompare(b.nextDate) || b.amount - a.amount);

  const bills = items.filter((i) => i.direction === 'out');
  const income = items.filter((i) => i.direction === 'in');
  const round = (n: number) => Math.round(n * 100) / 100;

  const dueByAccount = new Map<number | null, number>();
  for (const b of bills) dueByAccount.set(b.accountId, (dueByAccount.get(b.accountId) ?? 0) + b.amount);
  const accountRows: UpcomingAccount[] = [...dueByAccount.entries()]
    .map(([accountId, due]) => {
      const account = accountId != null ? accountById.get(accountId) : undefined;
      return {
        accountId,
        name: account?.name ?? 'Unlinked',
        // Only CHF balances are compared: a foreign balance would need a rate and these are CHF bills.
        balanceChf: account?.currency === 'CHF' ? account.currentBalance ?? null : null,
        balanceAsOf: account?.lastUpdated?.slice(0, 10) ?? null,
        due: round(due),
      };
    })
    .sort((a, b) => b.due - a.due);

  return {
    days,
    bills,
    income,
    totals: {
      billsDue: round(bills.reduce((s, b) => s + b.amount, 0)),
      billsPersonal: round(bills.reduce((s, b) => s + b.personalAmount, 0)),
      incomeExpected: round(income.reduce((s, i) => s + i.amount, 0)),
    },
    accounts: accountRows,
  };
}
