import { desc, eq, isNull, lt, or, sql } from 'drizzle-orm';
import { db } from '../db/connection.js';
import * as schema from '../db/schema.js';

export async function getDataQuality() {
  const [txCount] = await db.select({ count: sql<number>`count(*)` }).from(schema.transactions);
  const [uncategorized] = await db
    .select({ count: sql<number>`count(*)` })
    .from(schema.transactions)
    .where(sql`${schema.transactions.transactionType} = 'spending' and ${schema.transactions.category} is null`);
  const [missingChf] = await db
    .select({ count: sql<number>`count(*)` })
    .from(schema.transactions)
    .where(sql`${schema.transactions.currency} != 'CHF' and ${schema.transactions.amountChf} is null`);
  const [unlinked] = await db.select({ count: sql<number>`count(*)` }).from(schema.transactions).where(isNull(schema.transactions.accountId));
  const [duplicates] = await db.select({ count: sql<number>`count(*)` }).from(schema.transactions).where(eq(schema.transactions.isDuplicate, true));

  const latestImports = await db
    .select()
    .from(schema.importBatches)
    .orderBy(desc(schema.importBatches.createdAt))
    .limit(10);

  const stalePriceCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const stalePrices = await db
    .select()
    .from(schema.priceCache)
    .where(or(lt(schema.priceCache.fetchedAt, stalePriceCutoff), isNull(schema.priceCache.currentPrice)))
    .limit(20);

  const accounts = await db.select().from(schema.accounts);
  const accountsMissingBalance = accounts.filter((account) => account.currentBalance === null).length;

  const total = txCount?.count ?? 0;
  const issueCount =
    (uncategorized?.count ?? 0) +
    (missingChf?.count ?? 0) +
    (unlinked?.count ?? 0) +
    (duplicates?.count ?? 0) +
    accountsMissingBalance +
    stalePrices.length;

  const score = total === 0
    ? 0
    : Math.max(0, Math.round(100 - Math.min(60, (issueCount / Math.max(total, 1)) * 100)));

  return {
    score,
    transactionCount: total,
    issueCount,
    uncategorizedCount: uncategorized?.count ?? 0,
    missingChfCount: missingChf?.count ?? 0,
    unlinkedCount: unlinked?.count ?? 0,
    duplicateCount: duplicates?.count ?? 0,
    accountCount: accounts.length,
    accountsMissingBalance,
    stalePriceCount: stalePrices.length,
    latestImports,
    stalePrices,
  };
}
