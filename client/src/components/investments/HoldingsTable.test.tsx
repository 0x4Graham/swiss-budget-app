import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { HoldingWithPrice } from '@/api/investments';
import { formatCurrency } from '@/utils/formatCurrency';
import { HoldingsTable } from './HoldingsTable';

function renderHolding(prices: Partial<HoldingWithPrice>) {
  const holding: HoldingWithPrice = {
    id: 1, securityName: 'Saxo Example', isin: null, ticker: null, exchange: null, assetClass: null,
    currency: 'USD', quantity: 1, averagePrice: null, marketPrice: 125, valuationChf: null,
    portfolioPercentage: null, snapshotDate: '2026-03-07', livePrice: null, livePriceCurrency: null,
    previousClose: null, changePercent: null, priceUpdatedAt: null, unrealizedPnl: null,
    ...prices,
  };
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <HoldingsTable holdings={[holding]} unresolvedISINs={[]} />
    </QueryClientProvider>,
  );
}

describe('holding prices', () => {
  it('labels the broker price with its snapshot date when a quote is unavailable', () => {
    const table = renderHolding({
      livePriceCurrency: 'EUR', changePercent: 5, priceUpdatedAt: '2026-03-06T12:00:00Z',
    });
    expect(table).toContain(formatCurrency(125, 'USD'));
    expect(table).toContain('Broker snapshot · 7 Mar 2026');
    expect(table).not.toContain('+5.0%');
    expect(table).not.toContain('m ago');
    expect(table).not.toContain('Live Price');
  });

  it('prefers the quote and its own currency when available', () => {
    const table = renderHolding({ livePrice: 112, livePriceCurrency: 'EUR', changePercent: 5 });
    expect(table).toContain(formatCurrency(112, 'EUR'));
    expect(table).toContain('+5.0%');
    expect(table).not.toContain('Broker snapshot');
  });

  it('uses the holding currency for a quote with no reported currency', () => {
    expect(renderHolding({ livePrice: 112 })).toContain(formatCurrency(112, 'USD'));
  });

  it('distinguishes a zero broker price from an absent price', () => {
    expect(renderHolding({ marketPrice: 0 })).toContain(formatCurrency(0, 'USD'));
    expect(renderHolding({ marketPrice: null })).toContain('No price');
  });
});
