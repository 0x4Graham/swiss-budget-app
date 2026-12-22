import { db } from '../db/connection.js';
import * as schema from '../db/schema.js';
import { and, desc, eq, sql } from 'drizzle-orm';
import { fetchRate } from '../external/fx-rates.client.js';
import { logger } from '../utils/logger.js';

/**
 * Hardcoded fallback rates to CHF for when the API is unavailable.
 * These are approximate and should be updated periodically.
 */
const FALLBACK_RATES_TO_CHF: Record<string, number> = {
  ZAR: 0.04822,
};

/**
 * Get the exchange rate from `from` to `to` for a given date.
 * Checks the local DB cache first; falls back to the Frankfurter API and
 * caches the result. Uses hardcoded fallback rates as a last resort.
 */
export async function getRate(
  date: string,
  from: string,
  to: string,
): Promise<number> {
  if (from === to) return 1;

  // Normalise date to YYYY-MM-DD
  const normalisedDate = date.substring(0, 10);

  // Check cache
  const cached = await db
    .select()
    .from(schema.exchangeRates)
    .where(
      and(
        eq(schema.exchangeRates.date, normalisedDate),
        eq(schema.exchangeRates.baseCurrency, from),
        eq(schema.exchangeRates.targetCurrency, to),
      ),
    )
    .limit(1);

  if (cached.length > 0 && cached[0]!.rate !== null) {
    return cached[0]!.rate;
  }

  // Fetch from Frankfurter (will use nearest available trading day)
  let rate: number;
  try {
    rate = await fetchRate(normalisedDate, from, to);
  } catch (err) {
    // Prefer the most recent stored rate for this pair (on or before the date, else any date):
    // a rate a few days old is far closer than treating the amount as CHF. Not cached.
    const [lastKnown] = await db
      .select()
      .from(schema.exchangeRates)
      .where(and(eq(schema.exchangeRates.baseCurrency, from), eq(schema.exchangeRates.targetCurrency, to)))
      .orderBy(sql`${schema.exchangeRates.date} > ${normalisedDate}`, desc(schema.exchangeRates.date))
      .limit(1);
    if (lastKnown?.rate != null) {
      logger.warn({ date: normalisedDate, from, to, rateDate: lastKnown.date }, 'FX API failed, using last stored rate (not cached)');
      return lastKnown.rate;
    }
    // Try hardcoded fallback for known currency pairs — but never cache it,
    // or the approximate rate would be served as historical truth forever
    if (to === 'CHF' && FALLBACK_RATES_TO_CHF[from] !== undefined) {
      logger.warn(
        { date: normalisedDate, from, to },
        'FX API failed, using approximate fallback rate (not cached)',
      );
      return FALLBACK_RATES_TO_CHF[from];
    }
    logger.warn({ err, date: normalisedDate, from, to }, 'FX rate fetch failed');
    throw new Error(`FX rate unavailable for ${from} -> ${to} on ${normalisedDate}`, { cause: err });
  }

  // Cache in DB (ignore conflicts — unique index on date+base+target)
  try {
    await db
      .insert(schema.exchangeRates)
      .values({
        date: normalisedDate,
        baseCurrency: from,
        targetCurrency: to,
        rate,
      })
      .onConflictDoNothing();
  } catch (err) {
    logger.warn({ err }, 'Failed to cache exchange rate');
  }

  return rate;
}

/**
 * Convert any currency amount to CHF using historical rates.
 * If the currency is already CHF, returns the amount unchanged.
 */
export async function convertToChf(
  amount: number,
  currency: string,
  date: string,
): Promise<number> {
  if (currency === 'CHF') return amount;

  const rate = await getRate(date, currency, 'CHF');
  return Math.round(amount * rate * 100) / 100;
}
