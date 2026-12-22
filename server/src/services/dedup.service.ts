import { db } from '../db/connection.js';
import * as schema from '../db/schema.js';
import { eq, and, gte, lte } from 'drizzle-orm';
import type { ParsedTransaction } from '../types/index.js';
import { logger } from '../utils/logger.js';

/** Shift an ISO date (YYYY-MM-DD) by whole days, in UTC so a clock change cannot skip one. */
function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Simple description similarity: check if one is a substring of the other
 * (case-insensitive, trimmed).
 */
function descriptionsAreSimilar(a: string, b: string): boolean {
  const an = a.toLowerCase().trim();
  const bn = b.toLowerCase().trim();
  if (an === bn) return true;
  if (an.length > 3 && bn.includes(an)) return true;
  if (bn.length > 3 && an.includes(bn)) return true;
  return false;
}

export interface DuplicateCheckResult {
  /** Indices into the input array that are duplicates of existing DB records */
  duplicateIndices: Set<number>;
}

/**
 * Find incoming transactions that are already in the ledger: same source, currency, amount
 * (±0.01) and a similar description. Returns the set of input indices that are duplicates.
 *
 * Same-day rows are matched first. After that a row one day off counts as the same payment only
 * when the file also covers the ledger row's day: the bank then moved the payment to another day.
 * If the file does not reach back to that day, it is a repeat purchase and is kept.
 *
 * A database error is thrown, never treated as "no duplicates".
 */
export async function findDuplicates(
  newTransactions: ParsedTransaction[],
  source: string,
): Promise<DuplicateCheckResult> {
  const duplicateIndices = new Set<number>();
  if (newTransactions.length === 0) return { duplicateIndices };
  // Each existing DB row may absorb at most ONE incoming transaction —
  // otherwise two legitimate identical purchases (e.g. flattened Twint rows)
  // both match the same existing row and one real transaction is lost
  const claimedIds = new Set<number>();

  const dates = newTransactions.map((tx) => tx.date).sort();
  const fileStart = dates[0]!;
  const fileEnd = dates[dates.length - 1]!;

  const existing = await db
    .select({
      id: schema.transactions.id,
      description: schema.transactions.description,
      amount: schema.transactions.amount,
      currency: schema.transactions.currency,
      date: schema.transactions.date,
    })
    .from(schema.transactions)
    .where(
      and(
        eq(schema.transactions.source, source),
        gte(schema.transactions.date, fileStart),
        lte(schema.transactions.date, fileEnd),
      ),
    );
  const byDate = new Map<string, typeof existing>();
  for (const row of existing) {
    const list = byDate.get(row.date);
    if (list) list.push(row);
    else byDate.set(row.date, [row]);
  }

  const claim = (i: number, date: string, sameText: (a: string, b: string) => boolean): void => {
    if (duplicateIndices.has(i)) return;
    const tx = newTransactions[i]!;
    const match = byDate.get(date)?.find(
      (row) =>
        !claimedIds.has(row.id) &&
        row.currency === tx.currency &&
        Math.abs(row.amount - tx.amount) < 0.0101 &&
        sameText(tx.description, row.description),
    );
    if (!match) return;
    duplicateIndices.add(i);
    claimedIds.add(match.id);
    logger.debug({ txDate: tx.date, candidateId: match.id }, 'Duplicate detected');
  };

  // Best evidence first, across the whole file, so a weak match never takes a row a better one needs.
  const all = newTransactions.map((_, i) => i);
  for (const i of all) claim(i, newTransactions[i]!.date, (a, b) => a.trim() === b.trim());
  for (const i of all) claim(i, newTransactions[i]!.date, descriptionsAreSimilar);
  for (const i of all) {
    claim(i, addDays(newTransactions[i]!.date, -1), descriptionsAreSimilar);
    claim(i, addDays(newTransactions[i]!.date, 1), descriptionsAreSimilar);
  }

  return { duplicateIndices };
}

/**
 * Mark a transaction as a duplicate in the database.
 */
export async function markAsDuplicate(id: number): Promise<void> {
  await db
    .update(schema.transactions)
    .set({ isDuplicate: true })
    .where(eq(schema.transactions.id, id));
}
