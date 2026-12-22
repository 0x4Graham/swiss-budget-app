/** Which holdings count as held now, from the dated snapshots each broker import writes. */
import { db } from '../db/connection.js';
import * as schema from '../db/schema.js';

export type HoldingRow = typeof schema.holdings.$inferSelect;

/** Holdings have no source column: VIAC and Saxo rows carry a name prefix, everything else is Yuh. */
function holdingSourceGroup(securityName: string): 'viac' | 'saxo' | 'yuh' {
  if (securityName.startsWith('VIAC ')) return 'viac';
  if (securityName.startsWith('Saxo ')) return 'saxo';
  return 'yuh';
}

/**
 * Name of the marker row a snapshot gets when the source holds nothing. Without it a fully sold
 * portfolio would leave no rows for that date, and the previous snapshot would count for ever.
 */
export const NO_POSITIONS = 'No open positions';

/** The marker row to store for a source that was read on `snapshotDate` and held nothing. */
export function emptySnapshotRow(source: 'Yuh' | 'VIAC' | 'Saxo', snapshotDate: string): typeof schema.holdings.$inferInsert {
  return {
    securityName: source === 'Yuh' ? NO_POSITIONS : `${source} ${NO_POSITIONS}`,
    currency: 'CHF',
    quantity: 0,
    valuationChf: 0,
    snapshotDate,
  };
}

/**
 * Only the rows from each source's most recent snapshot — the positions
 * actually held now. The holdings table keeps every historical snapshot, so
 * iterating it raw resurrects long-sold positions.
 */
export async function currentHoldings(): Promise<HoldingRow[]> {
  const rows = await db.select().from(schema.holdings);
  const latestBySource = new Map<string, string>();
  for (const r of rows) {
    const group = holdingSourceGroup(r.securityName);
    const latest = latestBySource.get(group);
    if (!latest || r.snapshotDate > latest) latestBySource.set(group, r.snapshotDate);
  }
  return rows.filter(
    (r) =>
      r.snapshotDate === latestBySource.get(holdingSourceGroup(r.securityName)) &&
      !r.securityName.endsWith(NO_POSITIONS),
  );
}
