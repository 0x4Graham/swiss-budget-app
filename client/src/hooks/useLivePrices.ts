import { useQuery } from '@tanstack/react-query';
import { getQuote, getCandles } from '@/api/investments';
import type { QuoteData, CandleData } from '@/api/investments';

/** 15 minutes in milliseconds — matches server-side freshness window */
const PRICE_STALENESS_MS = 15 * 60 * 1000;

// ---------------------------------------------------------------------------
// Single ticker quote
// ---------------------------------------------------------------------------

export function useLivePrice(ticker: string | null | undefined) {
  return useQuery<QuoteData | null>({
    queryKey: ['price', ticker],
    queryFn: () => (ticker ? getQuote(ticker) : null),
    enabled: Boolean(ticker),
    staleTime: PRICE_STALENESS_MS,
    refetchOnWindowFocus: false,
  });
}

// ---------------------------------------------------------------------------
// Staleness helper
// ---------------------------------------------------------------------------

/**
 * Determine whether a price timestamp is stale (older than 15 min).
 * Returns `true` if stale, `false` if fresh, `null` if no timestamp.
 */
export function usePriceStaleness(fetchedAt: string | null | undefined): boolean | null {
  if (!fetchedAt) return null;
  const age = Date.now() - new Date(fetchedAt).getTime();
  return age > PRICE_STALENESS_MS;
}

// ---------------------------------------------------------------------------
// Candles for sparkline
// ---------------------------------------------------------------------------

export function useCandles(ticker: string | null | undefined, days = 7) {
  return useQuery<CandleData[]>({
    queryKey: ['candles', ticker, days],
    queryFn: () => (ticker ? getCandles(ticker, days) : []),
    enabled: Boolean(ticker),
    staleTime: 60 * 60 * 1000, // candles are stable — 1 hour
    refetchOnWindowFocus: false,
  });
}

// ---------------------------------------------------------------------------
// Price freshness for the entire portfolio
// ---------------------------------------------------------------------------

/**
 * Given a priceUpdatedAt timestamp string (ISO), returns:
 * - `isStale`: whether the price is older than PRICE_STALENESS_MS
 * - `minutesOld`: how many minutes old the price is
 */
export function getPriceFreshness(priceUpdatedAt: string | null): {
  isStale: boolean;
  minutesOld: number | null;
} {
  if (!priceUpdatedAt) return { isStale: true, minutesOld: null };
  const age = Date.now() - new Date(priceUpdatedAt).getTime();
  const minutesOld = Math.floor(age / (60 * 1000));
  return {
    isStale: age > PRICE_STALENESS_MS,
    minutesOld,
  };
}
