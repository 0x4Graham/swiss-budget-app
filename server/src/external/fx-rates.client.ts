// frankfurter.app now 301s to frankfurter.dev; hit the new host directly so a
// slow redirect hop can't eat into the request timeout.
const FRANKFURTER_BASE = 'https://api.frankfurter.dev/v1';

export interface FrankfurterRateResponse {
  amount: number;
  base: string;
  date: string;
  rates: Record<string, number>;
}

/**
 * Fetch exchange rate for a specific date.
 * GET https://api.frankfurter.dev/{date}?from={from}&to={to}
 */
export async function fetchRate(
  date: string,
  from: string,
  to: string,
): Promise<number> {
  if (from === to) return 1;

  const url = `${FRANKFURTER_BASE}/${date}?from=${from}&to=${to}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(5_000) });

  if (!response.ok) {
    throw new Error(
      `Frankfurter API error: ${response.status} ${response.statusText} for ${url}`,
    );
  }

  const data = (await response.json()) as FrankfurterRateResponse;

  const rate = data.rates[to];
  if (rate === undefined) {
    throw new Error(`No rate found for ${from} -> ${to} on ${date}`);
  }

  return rate;
}

/**
 * Fetch latest rates from a base currency to common currencies.
 * GET https://api.frankfurter.dev/latest?from={base}&to=EUR,USD,GBP
 */
export async function fetchLatestRates(
  base: string,
  targets: string[] = ['EUR', 'USD', 'GBP', 'CHF'],
): Promise<Record<string, number>> {
  const filteredTargets = targets.filter((t) => t !== base);
  if (filteredTargets.length === 0) return {};

  const url = `${FRANKFURTER_BASE}/latest?from=${base}&to=${filteredTargets.join(',')}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });

  if (!response.ok) {
    throw new Error(
      `Frankfurter API error: ${response.status} ${response.statusText} for ${url}`,
    );
  }

  const data = (await response.json()) as FrankfurterRateResponse;
  return data.rates;
}
