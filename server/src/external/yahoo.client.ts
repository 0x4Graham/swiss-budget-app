import axios from 'axios';
import { logger } from '../utils/logger.js';
import type { StockQuote } from './finnhub.client.js';

const YAHOO_BASE = 'https://query2.finance.yahoo.com/v8/finance/chart';

class YahooClient {
  /** Fetch a live quote from Yahoo Finance (free, no API key). */
  async getQuote(ticker: string): Promise<StockQuote | null> {
    try {
      const url = `${YAHOO_BASE}/${encodeURIComponent(ticker)}?range=1d&interval=1d`;
      const response = await axios.get(url, {
        timeout: 10_000,
        headers: { 'User-Agent': 'Mozilla/5.0' },
      });

      const result = response.data?.chart?.result?.[0];
      if (!result) return null;

      const meta = result.meta;
      if (!meta || !meta.regularMarketPrice) return null;

      return {
        currentPrice: meta.regularMarketPrice,
        previousClose: meta.chartPreviousClose ?? meta.previousClose ?? 0,
        dayHigh: meta.regularMarketDayHigh ?? 0,
        dayLow: meta.regularMarketDayLow ?? 0,
        dayOpen: meta.regularMarketOpen ?? 0,
        changePercent:
          meta.chartPreviousClose && meta.chartPreviousClose > 0
            ? ((meta.regularMarketPrice - meta.chartPreviousClose) / meta.chartPreviousClose) * 100
            : 0,
        currency: typeof meta.currency === 'string' ? meta.currency.toUpperCase() : null,
      };
    } catch (err) {
      logger.error({ err, ticker }, 'Failed to fetch Yahoo Finance quote');
      return null;
    }
  }
}

export const yahooClient = new YahooClient();
