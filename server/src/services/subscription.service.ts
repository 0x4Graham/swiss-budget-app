import { db } from '../db/connection.js';
import * as schema from '../db/schema.js';
import { and, eq, gte, sql, desc } from 'drizzle-orm';

// ── Types ────────────────────────────────────────────────────────────

export interface Subscription {
  id: number;
  merchantName: string;
  merchantPattern: string;
  category: string | null;
  frequency: string;
  currentAmount: number;
  currency: string | null;
  firstSeenDate: string | null;
  lastSeenDate: string | null;
  nextExpectedDate: string | null;
  status: string | null;
  isConfirmed: boolean | null;
  billingCycle: string | null;
  previousAmount: number | null;
  priceChangeDate: string | null;
  confidence: number | null;
  matchedTransactionCount: number | null;
  subcategory: string | null;
  notes: string | null;
}

export interface SubscriptionStats {
  monthlyRecurring: number;
  activeCount: number;
  priceCreepTotal: number;
  yoyChangePercent: number;
  subscriptionPercentOfSpending: number;
  totalMonthlySpending: number;
}

export interface CategoryBreakdownRow {
  category: string;
  count: number;
  monthlyAmount: number;
  percent: number;
}

export interface PriceIncrease {
  id: number;
  merchantName: string;
  previousAmount: number;
  currentAmount: number;
  changePercent: number;
  priceChangeDate: string | null;
}

export interface AnnualSavingsRow {
  id: number;
  merchantName: string;
  monthlyAmount: number;
  annualIfMonthly: number;
  estimatedAnnualPrice: number;
  potentialSavings: number;
}

export interface MonthlyCostPoint {
  month: string;
  amount: number;
}

// ── Helpers ──────────────────────────────────────────────────────────

function normalizeMerchant(raw: string): string {
  let name = raw.toLowerCase().trim();
  // Strip common suffixes
  name = name.replace(/\b(sa|ag|gmbh|ltd|inc|llc|corp|co\.?)\b/gi, '');
  // Strip card refs like *1234
  name = name.replace(/\*\d{4}/g, '');
  // Strip city/country at end after comma
  name = name.replace(/,\s*[a-z\s]+$/i, '');
  // Collapse whitespace
  name = name.replace(/\s+/g, ' ').trim();
  return name;
}

function titleCase(s: string): string {
  return s
    .split(' ')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function addDays(dateStr: string, days: number): string {
  // Calendar arithmetic in UTC: local-time setDate() lands a day early across a DST change.
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Charges only: a refund is not a billing event and must not count towards cadence or price. */
const isCharge = sql`${schema.transactions.amount} < 0`;

/** sd/mean ≤ 15% — the same merchant charging about the same amount. */
function isSteady(amounts: number[]): boolean {
  if (amounts.length === 0) return true;
  const mean = amounts.reduce((a, b) => a + b, 0) / amounts.length;
  return mean <= 0 || stdDev(amounts) / mean <= 0.15;
}

function daysBetween(a: string, b: string): number {
  return Math.abs((new Date(b).getTime() - new Date(a).getTime()) / 86_400_000);
}

function classifyFrequency(avgDays: number): string | null {
  if (avgDays >= 25 && avgDays <= 35) return 'monthly';
  if (avgDays >= 80 && avgDays <= 100) return 'quarterly';
  if (avgDays >= 340 && avgDays <= 400) return 'annual';
  return null;
}

function stdDev(values: number[]): number {
  if (values.length < 2) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

// ── Subcategory Classification ───────────────────────────────────────

const SUBCATEGORY_RULES: { patterns: string[]; subcategory: string }[] = [
  {
    patterns: ['openai', 'claude', 'anthropic', 'perplexity', 'copilot', 'midjourney', 'chatgpt'],
    subcategory: 'AI',
  },
  {
    patterns: ['netflix', 'spotify', 'disney', 'hulu', 'hbo', 'canal+', 'sky', 'youtube', 'apple tv', 'amazon prime', 'dazn', 'crunchyroll'],
    subcategory: 'Streaming & Media',
  },
  {
    patterns: ['replit', 'github', 'vercel', 'hetzner', 'aws', 'azure', 'digitalocean', 'heroku', 'netlify', 'cloudflare', 'godaddy', 'namecheap', 'notion', 'figma', 'canva', 'adobe', 'jetbrains', 'cursor', 'linear'],
    subcategory: 'Software & Dev Tools',
  },
  {
    patterns: ['expressvpn', 'nordvpn', 'protonvpn', 'surfshark', 'mullvad', 'keeper', '1password', 'lastpass', 'bitwarden', 'protonmail', 'proton'],
    subcategory: 'Security & Privacy',
  },
  {
    patterns: ['apple', 'icloud', 'google one', 'google storage', 'dropbox', 'onedrive'],
    subcategory: 'Cloud & Storage',
  },
  {
    patterns: ['oura', 'whoop', 'strava', 'fitbit', 'headspace', 'calm', 'noom', 'peloton', 'myfitnesspal'],
    subcategory: 'Health & Fitness',
  },
  {
    patterns: ['patreon', 'substack', 'twitch', 'kofi', 'buy me a coffee'],
    subcategory: 'Creators & Content',
  },
  {
    patterns: ['sncf', 'uber', 'lyft', 'bolt', 'lime', 'sbb', 'publibike'],
    subcategory: 'Transport',
  },
];

function classifySubcategory(merchantPattern: string): string {
  const lower = merchantPattern.toLowerCase();
  for (const rule of SUBCATEGORY_RULES) {
    if (rule.patterns.some((p) => lower.includes(p))) {
      return rule.subcategory;
    }
  }
  return 'Other';
}

// ── Detection ────────────────────────────────────────────────────────

interface MerchantGroup {
  dates: string[];
  amounts: number[];
  category: string | null;
  rawName: string;
}

function analyzeGroup(group: MerchantGroup) {
  const sortedDates = [...group.dates].sort();
  const intervals: number[] = [];
  for (let i = 1; i < sortedDates.length; i++) {
    intervals.push(daysBetween(sortedDates[i - 1]!, sortedDates[i]!));
  }

  const avgInterval = intervals.length > 0
    ? intervals.reduce((a, b) => a + b, 0) / intervals.length
    : 30; // default to monthly for single-tx

  // Classify frequency, but for category-tagged subs we'll allow a fallback
  const frequency = classifyFrequency(avgInterval);

  // Current amount = median of last 3 transactions (more robust than mean)
  const recentAmounts = group.amounts.slice(-3).sort((a, b) => a - b);
  const currentAmount = recentAmounts[Math.floor(recentAmounts.length / 2)]!;

  // Monthly equivalent for display
  const monthlyAmount =
    frequency === 'annual' ? currentAmount / 12
    : frequency === 'quarterly' ? currentAmount / 3
    : currentAmount;

  // Detect price changes: recent 3 vs earlier
  let previousAmount: number | null = null;
  let priceChangeDate: string | null = null;
  if (group.amounts.length >= 6) {
    const earlierAmounts = group.amounts.slice(0, -3);
    const earlierMedian = earlierAmounts.sort((a, b) => a - b)[Math.floor(earlierAmounts.length / 2)]!;
    if (Math.abs(currentAmount - earlierMedian) > 0.5) {
      previousAmount = Math.round(earlierMedian * 100) / 100;
      priceChangeDate = sortedDates[sortedDates.length - 3] ?? null;
    }
  }

  // Confidence
  const now = new Date().toISOString().slice(0, 10);
  const recencyDays = daysBetween(sortedDates[sortedDates.length - 1]!, now);
  const recencyScore = Math.max(0, 1 - recencyDays / 90);
  const countScore = Math.min(1, group.dates.length / 12);
  const regularityScore = intervals.length > 0
    ? 1 - Math.min(1, stdDev(intervals) / (avgInterval || 1))
    : 0.5;
  const confidence = Math.round((recencyScore * 0.4 + countScore * 0.3 + regularityScore * 0.3) * 100) / 100;

  const firstSeenDate = sortedDates[0]!;
  const lastSeenDate = sortedDates[sortedDates.length - 1]!;
  const nextExpectedDate = addDays(lastSeenDate, Math.round(avgInterval));

  // Status based on recency
  const effectiveInterval = frequency === 'annual' ? 365 : frequency === 'quarterly' ? 90 : 30;
  const status = recencyDays > effectiveInterval * 2 ? 'cancelled' : 'active';

  return {
    frequency: frequency ?? 'monthly',
    /** False when the charges do not fit a known rhythm and 'monthly' is only a guess. */
    frequencyKnown: frequency !== null && intervals.length > 0,
    currentAmount: Math.round(currentAmount * 100) / 100,
    monthlyAmount: Math.round(monthlyAmount * 100) / 100,
    previousAmount,
    priceChangeDate,
    confidence,
    firstSeenDate,
    lastSeenDate,
    nextExpectedDate,
    status,
    matchedTransactionCount: group.dates.length,
  };
}

export async function detectSubscriptions(): Promise<{ detected: number; updated: number }> {
  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - 24);
  const cutoffStr = cutoff.toISOString().slice(0, 10);

  // Get existing confirmed subscriptions to avoid overwriting
  const confirmed = await db
    .select({ merchantPattern: schema.subscriptions.merchantPattern })
    .from(schema.subscriptions)
    .where(eq(schema.subscriptions.isConfirmed, true));
  const confirmedSet = new Set(confirmed.map((c) => c.merchantPattern));

  let detected = 0;
  let updated = 0;

  // ── Pass 1: Category-based — trust transactions already tagged as "Subscriptions" ──
  const catRows = await db
    .select({
      merchant: schema.transactions.merchant,
      description: schema.transactions.description,
      date: schema.transactions.date,
      amount: sql<number>`ABS(COALESCE(${schema.transactions.amountChf}, ${schema.transactions.amount}))`,
      category: schema.transactions.category,
    })
    .from(schema.transactions)
    .where(
      and(
        gte(schema.transactions.date, cutoffStr),
        eq(schema.transactions.category, 'Subscriptions'),
        eq(schema.transactions.isDuplicate, false),
        isCharge,
      ),
    )
    .orderBy(schema.transactions.date);

  const catGroups = new Map<string, MerchantGroup>();
  for (const row of catRows) {
    const rawName = row.merchant || row.description;
    const key = normalizeMerchant(rawName);
    if (!key) continue;

    let group = catGroups.get(key);
    if (!group) {
      group = { dates: [], amounts: [], category: 'Subscriptions', rawName };
      catGroups.set(key, group);
    }
    group.dates.push(row.date);
    group.amounts.push(row.amount);
  }

  const processedPatterns = new Set<string>();

  for (const [pattern, group] of catGroups) {
    if (confirmedSet.has(pattern)) continue;
    // Accept even single-transaction merchants if they're category-tagged
    if (group.dates.length < 1) continue;

    const analysis = analyzeGroup(group);
    const merchantName = titleCase(normalizeMerchant(group.rawName) || group.rawName);

    const existing = await db
      .select({ id: schema.subscriptions.id })
      .from(schema.subscriptions)
      .where(eq(schema.subscriptions.merchantPattern, pattern))
      .limit(1);

    if (existing.length > 0) {
      await db.update(schema.subscriptions).set({
        ...(analysis.frequencyKnown ? { frequency: analysis.frequency, billingCycle: analysis.frequency } : {}),
        currentAmount: analysis.currentAmount,
        lastSeenDate: analysis.lastSeenDate,
        nextExpectedDate: analysis.nextExpectedDate,
        confidence: analysis.confidence,
        matchedTransactionCount: analysis.matchedTransactionCount,
        previousAmount: analysis.previousAmount,
        priceChangeDate: analysis.priceChangeDate,
        status: analysis.status,
        category: 'Subscriptions',
        subcategory: classifySubcategory(pattern),
      }).where(eq(schema.subscriptions.id, existing[0]!.id));
      updated++;
    } else {
      await db.insert(schema.subscriptions).values({
        merchantName,
        merchantPattern: pattern,
        category: 'Subscriptions',
        subcategory: classifySubcategory(pattern),
        frequency: analysis.frequency,
        currentAmount: analysis.currentAmount,
        currency: 'CHF',
        firstSeenDate: analysis.firstSeenDate,
        lastSeenDate: analysis.lastSeenDate,
        nextExpectedDate: analysis.nextExpectedDate,
        status: analysis.status,
        isConfirmed: false,
        billingCycle: analysis.frequency,
        previousAmount: analysis.previousAmount,
        priceChangeDate: analysis.priceChangeDate,
        confidence: analysis.confidence,
        matchedTransactionCount: analysis.matchedTransactionCount,
      });
      detected++;
    }
    processedPatterns.add(pattern);
  }

  // ── Pass 2: Interval-based detection on all other spending transactions ──
  const allRows = await db
    .select({
      merchant: schema.transactions.merchant,
      description: schema.transactions.description,
      date: schema.transactions.date,
      amount: sql<number>`ABS(COALESCE(${schema.transactions.amountChf}, ${schema.transactions.amount}))`,
      category: schema.transactions.category,
    })
    .from(schema.transactions)
    .where(
      and(
        gte(schema.transactions.date, cutoffStr),
        eq(schema.transactions.transactionType, 'spending'),
        eq(schema.transactions.isDuplicate, false),
        isCharge,
      ),
    )
    .orderBy(schema.transactions.date);

  const allGroups = new Map<string, MerchantGroup>();
  for (const row of allRows) {
    const rawName = row.merchant || row.description;
    const key = normalizeMerchant(rawName);
    if (!key) continue;

    let group = allGroups.get(key);
    if (!group) {
      group = { dates: [], amounts: [], category: row.category, rawName };
      allGroups.set(key, group);
    }
    group.dates.push(row.date);
    group.amounts.push(row.amount);
  }

  for (const [pattern, group] of allGroups) {
    if (processedPatterns.has(pattern)) continue; // already handled in pass 1
    if (confirmedSet.has(pattern)) continue;
    if (group.dates.length < 3) continue;

    const sortedDates = [...group.dates].sort();
    const intervals: number[] = [];
    for (let i = 1; i < sortedDates.length; i++) {
      intervals.push(daysBetween(sortedDates[i - 1]!, sortedDates[i]!));
    }

    const avgInterval = intervals.reduce((a, b) => a + b, 0) / intervals.length;
    const frequency = classifyFrequency(avgInterval);
    if (!frequency) continue;

    // Amount consistency. A price change is a step, not noise: the charges before it and the
    // three since must each be steady, otherwise a raised price would hide the subscription.
    const steady =
      isSteady(group.amounts) ||
      (group.amounts.length >= 6 && isSteady(group.amounts.slice(0, -3)) && isSteady(group.amounts.slice(-3)));
    if (!steady) continue;

    const analysis = analyzeGroup(group);
    const merchantName = titleCase(normalizeMerchant(group.rawName) || group.rawName);

    const existing = await db
      .select({ id: schema.subscriptions.id })
      .from(schema.subscriptions)
      .where(eq(schema.subscriptions.merchantPattern, pattern))
      .limit(1);

    if (existing.length > 0) {
      await db.update(schema.subscriptions).set({
        ...(analysis.frequencyKnown ? { frequency: analysis.frequency, billingCycle: analysis.frequency } : {}),
        currentAmount: analysis.currentAmount,
        lastSeenDate: analysis.lastSeenDate,
        nextExpectedDate: analysis.nextExpectedDate,
        confidence: analysis.confidence,
        matchedTransactionCount: analysis.matchedTransactionCount,
        previousAmount: analysis.previousAmount,
        priceChangeDate: analysis.priceChangeDate,
        status: analysis.status,
        category: group.category,
        subcategory: classifySubcategory(pattern),
      }).where(eq(schema.subscriptions.id, existing[0]!.id));
      updated++;
    } else {
      await db.insert(schema.subscriptions).values({
        merchantName,
        merchantPattern: pattern,
        category: group.category,
        subcategory: classifySubcategory(pattern),
        frequency: analysis.frequency,
        currentAmount: analysis.currentAmount,
        currency: 'CHF',
        firstSeenDate: analysis.firstSeenDate,
        lastSeenDate: analysis.lastSeenDate,
        nextExpectedDate: analysis.nextExpectedDate,
        status: analysis.status,
        isConfirmed: false,
        billingCycle: analysis.frequency,
        previousAmount: analysis.previousAmount,
        priceChangeDate: analysis.priceChangeDate,
        confidence: analysis.confidence,
        matchedTransactionCount: analysis.matchedTransactionCount,
      });
      detected++;
    }
  }

  return { detected, updated };
}

// ── CRUD ─────────────────────────────────────────────────────────────

export async function getSubscriptions(): Promise<Subscription[]> {
  return db
    .select()
    .from(schema.subscriptions)
    .orderBy(desc(schema.subscriptions.currentAmount));
}

export async function updateSubscription(
  id: number,
  updates: Partial<Subscription>,
): Promise<Subscription | undefined> {
  await db.update(schema.subscriptions).set(updates).where(eq(schema.subscriptions.id, id));
  const rows = await db
    .select()
    .from(schema.subscriptions)
    .where(eq(schema.subscriptions.id, id));
  return rows[0];
}

export async function deleteSubscription(id: number): Promise<void> {
  await db.delete(schema.subscriptions).where(eq(schema.subscriptions.id, id));
}

// ── Stats ────────────────────────────────────────────────────────────

export async function getSubscriptionStats(): Promise<SubscriptionStats> {
  const subs = await db
    .select()
    .from(schema.subscriptions)
    .where(eq(schema.subscriptions.status, 'active'));

  let monthlyRecurring = 0;
  let priceCreepTotal = 0;

  for (const sub of subs) {
    const monthlyAmount =
      sub.frequency === 'annual'
        ? sub.currentAmount / 12
        : sub.frequency === 'quarterly'
          ? sub.currentAmount / 3
          : sub.currentAmount;
    monthlyRecurring += monthlyAmount;

    if (sub.previousAmount != null && sub.currentAmount > sub.previousAmount) {
      const diff =
        sub.frequency === 'annual'
          ? (sub.currentAmount - sub.previousAmount) / 12
          : sub.frequency === 'quarterly'
            ? (sub.currentAmount - sub.previousAmount) / 3
            : sub.currentAmount - sub.previousAmount;
      priceCreepTotal += diff;
    }
  }

  // YoY: compare subscription spending last 12m vs prior 12m
  const now = new Date();
  const oneYearAgo = new Date(now);
  oneYearAgo.setFullYear(now.getFullYear() - 1);
  const twoYearsAgo = new Date(now);
  twoYearsAgo.setFullYear(now.getFullYear() - 2);

  const thisYearTotal = monthlyRecurring * 12;
  // Rough proxy from previous amounts
  let lastYearTotal = 0;
  for (const sub of subs) {
    const amt = sub.previousAmount ?? sub.currentAmount;
    const monthly =
      sub.frequency === 'annual' ? amt / 12 : sub.frequency === 'quarterly' ? amt / 3 : amt;
    lastYearTotal += monthly;
  }
  lastYearTotal *= 12;

  const yoyChangePercent =
    lastYearTotal > 0 ? ((thisYearTotal - lastYearTotal) / lastYearTotal) * 100 : 0;

  // Subscription % of total spending
  const thisMonthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  const spendingRows = await db
    .select({
      total: sql<number>`SUM(ABS(COALESCE(${schema.transactions.amountChf}, ${schema.transactions.amount})))`,
    })
    .from(schema.transactions)
    .where(
      and(
        gte(schema.transactions.date, thisMonthStart),
        eq(schema.transactions.transactionType, 'spending'),
        eq(schema.transactions.isDuplicate, false),
      ),
    );

  const totalMonthlySpending = spendingRows[0]?.total ?? 0;
  const subscriptionPercentOfSpending =
    totalMonthlySpending > 0 ? (monthlyRecurring / totalMonthlySpending) * 100 : 0;

  return {
    monthlyRecurring: Math.round(monthlyRecurring * 100) / 100,
    activeCount: subs.length,
    priceCreepTotal: Math.round(priceCreepTotal * 100) / 100,
    yoyChangePercent: Math.round(yoyChangePercent * 10) / 10,
    subscriptionPercentOfSpending: Math.round(subscriptionPercentOfSpending * 10) / 10,
    totalMonthlySpending: Math.round(totalMonthlySpending * 100) / 100,
  };
}

// ── Category Breakdown ───────────────────────────────────────────────

export async function getCategoryBreakdown(): Promise<CategoryBreakdownRow[]> {
  const subs = await db
    .select()
    .from(schema.subscriptions)
    .where(eq(schema.subscriptions.status, 'active'));

  const categoryMap = new Map<string, { count: number; amount: number }>();
  let totalMonthly = 0;

  for (const sub of subs) {
    const cat = sub.category || 'Other';
    const monthly =
      sub.frequency === 'annual'
        ? sub.currentAmount / 12
        : sub.frequency === 'quarterly'
          ? sub.currentAmount / 3
          : sub.currentAmount;
    totalMonthly += monthly;

    const entry = categoryMap.get(cat) || { count: 0, amount: 0 };
    entry.count++;
    entry.amount += monthly;
    categoryMap.set(cat, entry);
  }

  return Array.from(categoryMap.entries())
    .map(([category, { count, amount }]) => ({
      category,
      count,
      monthlyAmount: Math.round(amount * 100) / 100,
      percent: totalMonthly > 0 ? Math.round((amount / totalMonthly) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.monthlyAmount - a.monthlyAmount);
}

// ── Price Increases ──────────────────────────────────────────────────

export async function getPriceIncreases(): Promise<PriceIncrease[]> {
  const subs = await db.select().from(schema.subscriptions);

  return subs
    // A cancelled subscription's last price is history, not an increase to act on.
    .filter((s) => s.status === 'active' && s.previousAmount != null && s.currentAmount > s.previousAmount)
    .map((s) => ({
      id: s.id,
      merchantName: s.merchantName,
      previousAmount: s.previousAmount!,
      currentAmount: s.currentAmount,
      changePercent:
        Math.round(((s.currentAmount - s.previousAmount!) / s.previousAmount!) * 1000) / 10,
      priceChangeDate: s.priceChangeDate,
    }))
    .sort((a, b) => b.changePercent - a.changePercent);
}

// ── Annual Savings ───────────────────────────────────────────────────

export async function getAnnualSavingsOpportunities(): Promise<AnnualSavingsRow[]> {
  const subs = await db
    .select()
    .from(schema.subscriptions)
    .where(
      and(eq(schema.subscriptions.status, 'active'), eq(schema.subscriptions.frequency, 'monthly')),
    );

  return subs.map((s) => {
    const annualIfMonthly = s.currentAmount * 12;
    // Assume annual billing saves ~2 months
    const estimatedAnnualPrice = s.currentAmount * 10;
    const potentialSavings = annualIfMonthly - estimatedAnnualPrice;

    return {
      id: s.id,
      merchantName: s.merchantName,
      monthlyAmount: s.currentAmount,
      annualIfMonthly: Math.round(annualIfMonthly * 100) / 100,
      estimatedAnnualPrice: Math.round(estimatedAnnualPrice * 100) / 100,
      potentialSavings: Math.round(potentialSavings * 100) / 100,
    };
  });
}

// ── Monthly Cost History ─────────────────────────────────────────────

export async function getMonthlyCostHistory(months: number = 12): Promise<MonthlyCostPoint[]> {
  // Get active subscription merchant patterns
  const subs = await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.status, 'active'));
  if (subs.length === 0) return [];

  const patterns = subs.map((s) => s.merchantPattern);

  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - months);
  const cutoffStr = cutoff.toISOString().slice(0, 10);

  // Get transactions matching subscription merchants
  const txRows = await db
    .select({
      month: sql<string>`SUBSTR(${schema.transactions.date}, 1, 7)`,
      merchant: schema.transactions.merchant,
      description: schema.transactions.description,
      amount: sql<number>`ABS(COALESCE(${schema.transactions.amountChf}, ${schema.transactions.amount}))`,
    })
    .from(schema.transactions)
    .where(
      and(
        gte(schema.transactions.date, cutoffStr),
        eq(schema.transactions.transactionType, 'spending'),
        eq(schema.transactions.isDuplicate, false),
      ),
    );

  // Match transactions against subscription patterns
  const monthTotals = new Map<string, number>();

  for (const tx of txRows) {
    const rawName = tx.merchant || tx.description;
    const normalized = normalizeMerchant(rawName);
    if (!patterns.includes(normalized)) continue;

    const current = monthTotals.get(tx.month) ?? 0;
    monthTotals.set(tx.month, current + tx.amount);
  }

  return Array.from(monthTotals.entries())
    .map(([month, amount]) => ({ month, amount: Math.round(amount * 100) / 100 }))
    .sort((a, b) => a.month.localeCompare(b.month));
}
