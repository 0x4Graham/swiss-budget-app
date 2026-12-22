/**
 * The month in a few lines.
 *
 * One headline (what was saved, against a usual month), at most three category moves ranked
 * by how many francs they shifted — each with the payments behind it — and at most three
 * things that need a decision. A month where nothing stands out gets the headline and nothing else.
 *
 * Everything is computed from the same personal view of spending as the monthly summary and
 * the budget, so the numbers here always agree with the rest of the page. There is no cache
 * and no model: it is a handful of queries, and it is never stale.
 */
import { getBudgetPlan, UNCATEGORIZED, type BudgetPlan } from './budget.service.js';
import { getMonthlySummary, getPersonalCosts } from './monthly.service.js';
import { getPriceIncreases } from './subscription.service.js';
import { getUpcoming } from './upcoming.service.js';

export interface BriefLink {
  path: string;
  label: string;
}

export interface BriefMover {
  category: string;
  spent: number;
  typical: number;
  /** spent − typical: positive = more than usual. */
  delta: number;
  /** The largest payments behind an increase, e.g. "Garage CHF 600, Uber CHF 80". Empty for decreases. */
  drivers: string;
  link: BriefLink;
}

export interface BriefAttention {
  text: string;
  link?: BriefLink;
}

export interface MonthBrief {
  year: number;
  month: number;
  phase: BudgetPlan['phase'];
  headline: string;
  /** One more sentence of context for the headline, or null. */
  context: string | null;
  tone: 'positive' | 'neutral' | 'warning';
  movers: BriefMover[];
  attention: BriefAttention[];
}

/** A category move must clear both bars to be worth a line. */
const MIN_MOVE_CHF = 150;
const MIN_MOVE_SHARE = 0.25;
const MAX_MOVERS = 3;
const MAX_ATTENTION = 3;
/** Months of history behind "your usual month". */
const USUAL_MONTHS = 6;
/** Savings within this of the usual month count as "in line". */
const IN_LINE_CHF = 150;
/** Uncategorised spending below this does not distort a month enough to flag. */
const MIN_UNCATEGORISED_CHF = 100;

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function chf(value: number): string {
  // Swiss grouping written out by hand: Intl's de-CH separator differs between ICU versions.
  return `CHF ${String(Math.round(Math.abs(value))).replace(/\B(?=(\d{3})+(?!\d))/g, "'")}`;
}

function shiftMonth(year: number, month: number, offset: number): { year: number; month: number } {
  const index = year * 12 + (month - 1) + offset;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function monthRange(year: number, month: number): { from: string; to: string } {
  const mm = String(month).padStart(2, '0');
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { from: `${year}-${mm}-01`, to: `${year}-${mm}-${String(last).padStart(2, '0')}` };
}

function transactionsLink(category: string, year: number, month: number): BriefLink {
  const { from, to } = monthRange(year, month);
  const params = new URLSearchParams({ category, dateFrom: from, dateTo: to });
  return { path: `/transactions?${params.toString()}`, label: 'See transactions' };
}

/** What a usual month saves: the median of the previous months that have income imported. */
async function usualSaved(year: number, month: number): Promise<number | null> {
  const saved: number[] = [];
  for (let i = 1; i <= USUAL_MONTHS; i++) {
    const m = shiftMonth(year, month, -i);
    const summary = await getMonthlySummary(m.year, m.month);
    if (summary.totalIncome > 0) saved.push(summary.totalSaved);
  }
  return saved.length >= 3 ? median(saved) : null;
}

/** The biggest payments in each category this month, as the owner bears them. */
async function topPaymentsByCategory(year: number, month: number): Promise<Map<string, Array<{ name: string; cost: number }>>> {
  const { from, to } = monthRange(year, month);
  const byCategory = new Map<string, Map<string, number>>();
  for (const cost of await getPersonalCosts(from, to)) {
    if (cost.costChf <= 0) continue;
    const category = cost.row.category ?? UNCATEGORIZED;
    // Bank statements append the payee's address after a comma; the name alone is enough here.
    const name = (cost.row.merchant?.trim() || cost.row.description).split(',')[0]!.replace(/\s+/g, ' ').trim().slice(0, 32);
    let merchants = byCategory.get(category);
    if (!merchants) byCategory.set(category, (merchants = new Map()));
    merchants.set(name, (merchants.get(name) ?? 0) + cost.costChf);
  }
  const out = new Map<string, Array<{ name: string; cost: number }>>();
  for (const [category, merchants] of byCategory) {
    out.set(category, [...merchants].map(([name, cost]) => ({ name, cost })).sort((a, b) => b.cost - a.cost));
  }
  return out;
}

function pickMovers(plan: BudgetPlan, payments: Map<string, Array<{ name: string; cost: number }>>): BriefMover[] {
  const candidates = plan.categories
    .filter((c) => c.category !== UNCATEGORIZED)
    .map((c) => ({ c, delta: c.spent - c.typical }))
    .filter(({ c, delta }) => Math.abs(delta) >= MIN_MOVE_CHF && Math.abs(delta) >= MIN_MOVE_SHARE * Math.max(c.typical, c.spent))
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));

  const movers: BriefMover[] = [];
  let decreases = 0;
  for (const { c, delta } of candidates) {
    if (movers.length === MAX_MOVERS) break;
    // Money not spent is rarely the story; allow one such line so increases are not crowded out.
    if (delta < 0 && ++decreases > 1) continue;
    const top = delta > 0 ? (payments.get(c.category) ?? []).filter((p) => p.cost >= 20).slice(0, 2) : [];
    movers.push({
      category: c.category,
      spent: c.spent,
      typical: c.typical,
      delta: Math.round(delta * 100) / 100,
      drivers: top.map((p) => `${p.name} ${chf(p.cost)}`).join(', '),
      link: transactionsLink(c.category, plan.year, plan.month),
    });
  }
  return movers;
}

async function pickAttention(plan: BudgetPlan, income: number, today: Date): Promise<BriefAttention[]> {
  const items: BriefAttention[] = [];
  const budget: BriefLink = { path: '/budget', label: 'Open budget' };

  if (plan.phase === 'past' && income === 0 && plan.totals.spent > 0) {
    items.push({
      text: 'No income is imported for this month — the salary account statement is probably missing.',
      link: { path: '/import', label: 'Import' },
    });
  }

  if (plan.phase === 'current') {
    // Bills the ledger expects in the next 30 days against what the paying account holds.
    for (const account of (await getUpcoming(30, today)).accounts) {
      if (account.balanceChf != null && account.due > account.balanceChf) {
        items.push({
          text: `${account.name} holds ${chf(account.balanceChf)} but ${chf(account.due)} of bills are due in the next 30 days.`,
          link: budget,
        });
      }
    }
  }

  const over = plan.categories.filter((c) => c.status === 'over');
  for (const c of over.slice(0, 2)) {
    items.push({ text: `${c.category} is ${chf(c.spent - (c.limit ?? 0))} over its ${chf(c.limit ?? 0)} budget.`, link: budget });
  }
  if (over.length > 2) items.push({ text: `${over.length - 2} more budgets are over.`, link: budget });

  for (const c of plan.categories.filter((c) => c.status === 'watch').slice(0, 2)) {
    items.push({ text: `${c.category} is on pace for ${chf(c.projected)} against a ${chf(c.limit ?? 0)} budget.`, link: budget });
  }

  const uncategorised = plan.categories.find((c) => c.category === UNCATEGORIZED)?.spent ?? 0;
  if (uncategorised >= MIN_UNCATEGORISED_CHF) {
    items.push({ text: `${chf(uncategorised)} of spending has no category yet.`, link: { path: '/review', label: 'Review' } });
  }

  const monthKey = `${plan.year}-${String(plan.month).padStart(2, '0')}`;
  for (const p of await getPriceIncreases()) {
    if (p.priceChangeDate?.startsWith(monthKey)) {
      items.push({
        text: `${p.merchantName} went from ${chf(p.previousAmount)} to ${chf(p.currentAmount)}.`,
        link: { path: '/subscriptions', label: 'Subscriptions' },
      });
    }
  }

  return items.slice(0, MAX_ATTENTION);
}

export async function getMonthBrief(year: number, month: number, today: Date = new Date()): Promise<MonthBrief> {
  const plan = await getBudgetPlan(year, month, today);
  const summary = await getMonthlySummary(year, month);
  const name = MONTH_NAMES[month - 1]!;
  const base = { year, month, phase: plan.phase };

  if (plan.phase === 'future') {
    return { ...base, headline: `${name} has not started.`, context: null, tone: 'neutral', movers: [], attention: [] };
  }

  const attention = await pickAttention(plan, summary.totalIncome, today);

  if (plan.phase === 'current') {
    // A month in progress is not compared with complete months: say where it stands and where it is heading.
    const { spent, projected, typical } = plan.totals;
    const hot = typical > 0 && projected > typical * 1.15;
    return {
      ...base,
      headline: `Day ${plan.daysElapsed} of ${plan.daysInMonth}: ${chf(spent)} spent so far.`,
      context: typical > 0 ? `On course for about ${chf(projected)}; a usual month is ${chf(typical)}.` : null,
      tone: hot || attention.length > 0 ? 'warning' : 'neutral',
      movers: [],
      attention,
    };
  }

  const { totalIncome: income, totalSaved: saved, totalSpending: spending, savingsRate } = summary;
  const movers = pickMovers(plan, await topPaymentsByCategory(year, month));

  if (income === 0) {
    return {
      ...base,
      headline: spending > 0 ? `${name}: ${chf(spending)} spent.` : `${name}: nothing imported yet.`,
      context: null,
      tone: spending > 0 ? 'warning' : 'neutral',
      movers,
      attention,
    };
  }

  const usual = await usualSaved(year, month);
  const headline =
    saved >= 0
      ? `${name}: saved ${chf(saved)} (${Math.round(savingsRate)}% of income).`
      : `${name}: spent ${chf(saved)} more than came in.`;

  let context: string | null = null;
  let tone: MonthBrief['tone'] = saved < 0 ? 'warning' : 'neutral';
  if (usual != null) {
    const diff = saved - usual;
    if (Math.abs(diff) < IN_LINE_CHF) {
      context = 'In line with your usual month.';
    } else {
      context = `About ${chf(diff)} ${diff > 0 ? 'better' : 'worse'} than your usual month.`;
      if (saved >= 0) tone = diff > 0 ? 'positive' : 'warning';
    }
  }

  return { ...base, headline, context, tone, movers, attention };
}
