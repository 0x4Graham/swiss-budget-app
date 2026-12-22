/**
 * Merchant memory: what the ledger already knows about a payee.
 *
 * A new import of "PARKINGPAYAPP" should not need a rule when every earlier row says
 * Transport, and a new EKZ bill should arrive already split 50/50 because the last
 * ones were. Profiles are derived from the most recent categorised rows per merchant,
 * so a deliberate change of mind (re-labelling the latest rows) wins over old habit.
 *
 * Pure functions — no DB access — so the rules are easy to test.
 */

export interface HistoryRow {
  id: number;
  date: string;
  description: string;
  merchant: string | null;
  category: string | null;
  transactionType: string | null;
  personalShare: number | null;
  spreadMonths: number | null;
  isWorkRelated?: boolean | null;
}

export interface MerchantProfile {
  key: string;
  category: string;
  /** Share of the recent rows that carry `category` (0.6–1). */
  agreement: number;
  /** Rows the category decision is based on. */
  samples: number;
  /** Set only when recent rows agree strongly on a type. */
  transactionType?: string;
  /** Set only when the latest rows were split (e.g. 0.5 for bills shared with a partner). */
  personalShare?: number;
  /** Set only when the latest rows were spread over several months (quarterly/annual bills). */
  spreadMonths?: number;
  /** True when the merchant's latest rows were all reimbursable work expenses (e.g. coworking). */
  workRelated?: boolean;
}

/** Rows considered for category/type: recent behaviour beats old habit. */
const RECENT_FOR_CATEGORY = 5;
/** Rows considered for share/spread: these are set by hand, so follow the latest ones closely. */
const RECENT_FOR_TREATMENT = 3;
const MIN_CATEGORY_AGREEMENT = 0.6;
const MIN_TYPE_AGREEMENT = 0.8;

export function merchantKey(merchant: string | null | undefined, description: string): string {
  return (merchant?.trim() || description).toLowerCase().replace(/\s+/g, ' ').trim();
}

function mode<T>(values: T[]): { value: T; count: number } | null {
  const counts = new Map<T, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best: { value: T; count: number } | null = null;
  let tie = false;
  for (const [value, count] of counts) {
    if (!best || count > best.count) {
      best = { value, count };
      tie = false;
    } else if (count === best.count) {
      tie = true;
    }
  }
  return tie ? null : best;
}

export function buildMerchantProfiles(rows: HistoryRow[]): Map<string, MerchantProfile> {
  const byKey = new Map<string, HistoryRow[]>();
  for (const row of rows) {
    if (!row.category) continue;
    const key = merchantKey(row.merchant, row.description);
    if (!key) continue;
    const list = byKey.get(key);
    if (list) list.push(row);
    else byKey.set(key, [row]);
  }

  const profiles = new Map<string, MerchantProfile>();
  for (const [key, list] of byKey) {
    list.sort((a, b) => (a.date === b.date ? b.id - a.id : a.date < b.date ? 1 : -1));
    const recent = list.slice(0, RECENT_FOR_CATEGORY);

    const top = mode(recent.map((r) => r.category!));
    if (!top || top.count / recent.length < MIN_CATEGORY_AGREEMENT) continue;

    const profile: MerchantProfile = {
      key,
      category: top.value,
      agreement: top.count / recent.length,
      samples: recent.length,
    };

    const sameCategory = recent.filter((r) => r.category === top.value && r.transactionType);
    const type = mode(sameCategory.map((r) => r.transactionType!));
    if (type && sameCategory.length >= 2 && type.count / sameCategory.length >= MIN_TYPE_AGREEMENT) {
      profile.transactionType = type.value;
    }

    const latest = list.slice(0, RECENT_FOR_TREATMENT);
    const share = mode(latest.map((r) => r.personalShare));
    if (share && share.value != null && share.count >= 2) profile.personalShare = share.value;
    const spread = mode(latest.map((r) => ((r.spreadMonths ?? 1) > 1 ? r.spreadMonths : null)));
    if (spread && spread.value != null && spread.count >= 2) profile.spreadMonths = spread.value;
    // Stricter than the share: a merchant used for both work and private spending must not be auto-flagged.
    if (latest.length >= 2 && latest.every((r) => r.isWorkRelated === true)) profile.workRelated = true;

    profiles.set(key, profile);
  }
  return profiles;
}

/** Merchants that are a work expense by definition (coworking), even on first sight. */
const ALWAYS_WORK = /\bregus\b|^spaces\b/i;

export function isAlwaysWorkMerchant(merchant: string | null | undefined, description: string): boolean {
  return ALWAYS_WORK.test(merchant?.trim() || description);
}

/**
 * Whether history may re-type a freshly parsed row. Parsers only see one statement line, so
 * "Transfer to <own name>" lands as spending and a broker debit as spending; history knows better.
 * Income is never turned into spending or vice versa — the sign of the money is not in question.
 */
export function mayRetype(parsedType: string | null, historyType: string, amount: number): boolean {
  if (!parsedType || parsedType === historyType) return false;
  if (historyType === 'transfer') return parsedType === 'spending' || parsedType === 'income';
  if (historyType === 'investment') return parsedType === 'spending' && amount < 0;
  if (historyType === 'refund') return parsedType === 'income' && amount > 0;
  return false;
}
