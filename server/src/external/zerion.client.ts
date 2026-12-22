import axios from 'axios';

export interface ZerionPortfolio {
  totalValueChf: number;
  change1dChf: number;
  change1dPercent: number;
  distributionByType: {
    wallet: number;
    deposited: number;
    staked: number;
    locked: number;
    borrowed: number;
  };
}

export interface ZerionPosition {
  name: string;
  symbol: string;
  quantity: number;
  valueChf: number | null;
  priceChf: number | null;
  positionType: string;
  iconUrl: string | null;
  chainId: string | null;
  /** DeFi protocol for deposits/loans/rewards, e.g. "Aave V3"; null for plain wallet balances. */
  protocol: string | null;
}

interface ZerionPositionsResponse {
  links?: { next?: string | null };
  data: Array<{
    type: string;
    id: string;
    attributes: {
      position_type: string;
      quantity: {
        float: number;
      };
      value: number | null;
      price: number | null;
      protocol?: string | null;
      fungible_info: {
        name: string;
        symbol: string;
        icon: { url: string | null } | null;
        implementations: Array<{
          chain_id: string;
        }> | null;
      };
    };
    relationships?: { chain?: { data?: { id?: string } } };
  }>;
}

interface ZerionPortfolioResponse {
  data: {
    type: string;
    id: string;
    attributes: {
      positions_distribution_by_type: {
        wallet: number;
        deposited: number;
        borrowed: number;
        locked: number;
        staked: number;
      };
      total: {
        positions: number;
      };
      changes: {
        absolute_1d: number;
        percent_1d: number;
      };
    };
  };
}

// The Zerion key is on the demo tier: 1 request/second and ~300/day per org.
// Firing the portfolio and positions calls concurrently tripped the per-second
// limit, and the 429 used to be swallowed as "no positions" — wiping stored
// holdings. Requests are now serialised with a minimum gap and retried on 429,
// and failures throw so callers keep their last good snapshot.
const MIN_GAP_MS = 1100;
const MAX_RETRIES = 3;
let queue: Promise<unknown> = Promise.resolve();
let lastRequestAt = 0;

function authHeaders(): Record<string, string> {
  const apiKey = process.env.ZERION_API_KEY;
  if (!apiKey) throw new Error('ZERION_API_KEY not configured');
  return {
    Authorization: `Basic ${Buffer.from(`${apiKey}:`).toString('base64')}`,
    Accept: 'application/json',
  };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function zerionGet<T>(url: string, params?: Record<string, string>): Promise<T> {
  const run = async (): Promise<T> => {
    for (let attempt = 0; ; attempt++) {
      const wait = lastRequestAt + MIN_GAP_MS - Date.now();
      if (wait > 0) await sleep(wait);
      lastRequestAt = Date.now();
      try {
        const response = await axios.get<T>(url, { params, headers: authHeaders(), timeout: 15000 });
        return response.data;
      } catch (err) {
        const status = axios.isAxiosError(err) ? err.response?.status : undefined;
        if (status === 429 && attempt < MAX_RETRIES) {
          await sleep(MIN_GAP_MS * 2 ** (attempt + 1));
          continue;
        }
        throw err;
      }
    }
  };
  const result = queue.then(run, run);
  queue = result.catch(() => undefined);
  return result;
}

/** Zerion only supports simple (non-DeFi) positions for non-EVM addresses such as Solana. */
function positionsFilter(address: string): string {
  return address.startsWith('0x') ? 'no_filter' : 'only_simple';
}

export async function getPortfolio(address: string): Promise<ZerionPortfolio> {
  const data = await zerionGet<ZerionPortfolioResponse>(
    `https://api.zerion.io/v1/wallets/${address}/portfolio`,
    { currency: 'chf', 'filter[positions]': positionsFilter(address) },
  );
  const attrs = data.data.attributes;
  return {
    totalValueChf: attrs.total.positions,
    change1dChf: attrs.changes.absolute_1d,
    change1dPercent: attrs.changes.percent_1d,
    distributionByType: {
      wallet: attrs.positions_distribution_by_type.wallet,
      deposited: attrs.positions_distribution_by_type.deposited,
      staked: attrs.positions_distribution_by_type.staked,
      locked: attrs.positions_distribution_by_type.locked,
      borrowed: attrs.positions_distribution_by_type.borrowed,
    },
  };
}

/** All non-trash positions for a wallet. Loans are returned with a negative value. */
export async function getPositions(address: string): Promise<ZerionPosition[]> {
  const positions: ZerionPosition[] = [];
  let url: string | null = `https://api.zerion.io/v1/wallets/${address}/positions/`;
  let params: Record<string, string> | undefined = {
    currency: 'chf',
    'filter[positions]': positionsFilter(address),
    'filter[trash]': 'only_non_trash',
    sort: '-value',
  };

  while (url) {
    const page: ZerionPositionsResponse = await zerionGet<ZerionPositionsResponse>(url, params);
    for (const item of page.data) {
      const attrs = item.attributes;
      const isLoan = attrs.position_type === 'loan' || attrs.position_type === 'borrowed';
      const sign = isLoan ? -1 : 1;
      positions.push({
        name: attrs.fungible_info.name,
        symbol: attrs.fungible_info.symbol,
        quantity: attrs.quantity.float * sign,
        valueChf: attrs.value == null ? null : Math.abs(attrs.value) * sign,
        priceChf: attrs.price,
        positionType: attrs.position_type,
        iconUrl: attrs.fungible_info.icon?.url ?? null,
        chainId: item.relationships?.chain?.data?.id ?? attrs.fungible_info.implementations?.[0]?.chain_id ?? null,
        protocol: attrs.protocol ?? null,
      });
    }
    // The next link already carries the query string.
    url = page.links?.next ?? null;
    params = undefined;
  }
  return positions;
}
