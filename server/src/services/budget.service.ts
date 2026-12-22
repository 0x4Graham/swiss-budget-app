import { db } from '../db/connection.js';
import * as schema from '../db/schema.js';
import { eq } from 'drizzle-orm';
import { AppError } from '../middleware/error-handler.js';
import { getPersonalCosts } from './monthly.service.js';

export interface BudgetTarget {
  id: number;
  category: string;
  monthlyLimit: number;
  currency: string;
  isActive: boolean;
}

export interface BudgetStatus {
  id: number;
  category: string;
  limit: number;
  spent: number;
  remaining: number;
  percentUsed: number;
  currency: string;
}

export async function getBudgets(): Promise<BudgetTarget[]> {
  const rows = await db
    .select()
    .from(schema.budgetTargets)
    .where(eq(schema.budgetTargets.isActive, true));

  return rows.map((r) => ({
    id: r.id,
    category: r.category,
    monthlyLimit: r.monthlyLimit,
    currency: r.currency ?? 'CHF',
    isActive: r.isActive ?? true,
  }));
}

export async function createBudget(
  category: string,
  monthlyLimit: number,
  currency: string = 'CHF',
): Promise<BudgetTarget> {
  // Upsert: if same category exists, update it
  const existing = await db
    .select()
    .from(schema.budgetTargets)
    .where(eq(schema.budgetTargets.category, category))
    .limit(1);

  if (existing.length > 0 && existing[0]) {
    const updated = await db
      .update(schema.budgetTargets)
      .set({ monthlyLimit, currency, isActive: true })
      .where(eq(schema.budgetTargets.id, existing[0].id))
      .returning();
    const row = updated[0]!;
    return {
      id: row.id,
      category: row.category,
      monthlyLimit: row.monthlyLimit,
      currency: row.currency ?? 'CHF',
      isActive: row.isActive ?? true,
    };
  }

  const inserted = await db
    .insert(schema.budgetTargets)
    .values({ category, monthlyLimit, currency, isActive: true })
    .returning();
  const row = inserted[0]!;
  return {
    id: row.id,
    category: row.category,
    monthlyLimit: row.monthlyLimit,
    currency: row.currency ?? 'CHF',
    isActive: row.isActive ?? true,
  };
}

export async function updateBudget(
  id: number,
  updates: Partial<{ category: string; monthlyLimit: number; currency: string }>,
): Promise<BudgetTarget> {
  const updated = await db
    .update(schema.budgetTargets)
    .set(updates)
    .where(eq(schema.budgetTargets.id, id))
    .returning();

  if (updated.length === 0) {
    throw new AppError('NOT_FOUND', `Budget target ${id} not found`, 404);
  }

  const row = updated[0]!;
  return {
    id: row.id,
    category: row.category,
    monthlyLimit: row.monthlyLimit,
    currency: row.currency ?? 'CHF',
    isActive: row.isActive ?? true,
  };
}

export async function deleteBudget(id: number): Promise<void> {
  const updated = await db
    .update(schema.budgetTargets)
    .set({ isActive: false })
    .where(eq(schema.budgetTargets.id, id))
    .returning();

  if (updated.length === 0) {
    throw new AppError('NOT_FOUND', `Budget target ${id} not found`, 404);
  }
}

// ── Budget plan ──────────────────────────────────────────────────────────────

/** Months of history behind "typical" spend and the suggested limits. */
const HISTORY_MONTHS = 6;
export const UNCATEGORIZED = 'Uncategorized';

export type BudgetHealth = 'ok' | 'watch' | 'over' | 'unbudgeted';

export interface BudgetPlanCategory {
  category: string;
  budgetId: number | null;
  limit: number | null;
  spent: number;
  remaining: number | null;
  percentUsed: number | null;
  /** Median monthly spend over the previous six months (months without spend count as 0). */
  typical: number;
  /** Spend in each of the previous six months, oldest first. */
  history: number[];
  /** A limit that would have held in a normal month, rounded to a tidy figure. Null when there is no history. */
  suggestedLimit: number | null;
  /**
   * 'bill' = a few payments a month (insurance, tax, mortgage): pace within the month means nothing.
   * 'flex' = many small payments (groceries, dining): pace is the early-warning signal.
   */
  kind: 'bill' | 'flex';
  /** Expected month-end spend. Equals `spent` for months that are over. */
  projected: number;
  status: BudgetHealth;
}

export interface BudgetPlan {
  year: number;
  month: number;
  /** 'past' months are final; 'current' is in progress; 'future' has nothing yet. */
  phase: 'past' | 'current' | 'future';
  daysInMonth: number;
  /** Days of the month that have started (today included). */
  daysElapsed: number;
  totals: {
    budgeted: number;
    /** Spend in categories that have a limit. */
    spentBudgeted: number;
    /** Spend in categories without one. */
    spentUnbudgeted: number;
    spent: number;
    projected: number;
    /** What is left across budgets that are not already blown. */
    remaining: number;
    /** `remaining` in flex categories per day left; null outside the current month or with no flex budget. */
    flexPerDay: number | null;
    typical: number;
  };
  categories: BudgetPlanCategory[];
}

function ym(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

function shiftMonth(year: number, month: number, offset: number): { year: number; month: number } {
  const index = year * 12 + (month - 1) + offset;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Round a limit up to a figure a person would pick. */
export function tidyLimit(amount: number): number {
  if (amount <= 0) return 0;
  const step = amount < 100 ? 10 : amount < 500 ? 25 : amount < 2000 ? 50 : 100;
  return Math.ceil(amount / step) * step;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Budgets against the same personal view of spending as the monthly summary
 * (joint share, refunds netted, lumpy bills spread, work expenses out), with the
 * context a limit needs to be useful: what is typical, where the month is heading,
 * and what a sensible limit would be for categories that have none.
 */
export async function getBudgetPlan(year: number, month: number, today: Date = new Date()): Promise<BudgetPlan> {
  const budgets = await getBudgets();
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const thisMonth = ym(year, month);
  const todayMonth = ym(today.getFullYear(), today.getMonth() + 1);
  const phase: BudgetPlan['phase'] = thisMonth < todayMonth ? 'past' : thisMonth > todayMonth ? 'future' : 'current';
  const daysElapsed = phase === 'past' ? daysInMonth : phase === 'future' ? 0 : Math.min(today.getDate(), daysInMonth);

  const first = shiftMonth(year, month, -HISTORY_MONTHS);
  const historyMonths = Array.from({ length: HISTORY_MONTHS }, (_, i) => {
    const m = shiftMonth(first.year, first.month, i);
    return ym(m.year, m.month);
  });
  const costs = await getPersonalCosts(`${historyMonths[0]}-01`, `${thisMonth}-${String(daysInMonth).padStart(2, '0')}`);

  // category → month → { amount, payments }
  const byCategory = new Map<string, Map<string, { amount: number; payments: number }>>();
  for (const cost of costs) {
    const category = cost.row.category ?? UNCATEGORIZED;
    let months = byCategory.get(category);
    if (!months) byCategory.set(category, (months = new Map()));
    const cell = months.get(cost.month) ?? { amount: 0, payments: 0 };
    cell.amount += cost.costChf;
    if (cost.costChf > 0) cell.payments += 1;
    months.set(cost.month, cell);
  }
  for (const budget of budgets) if (!byCategory.has(budget.category)) byCategory.set(budget.category, new Map());

  const budgetByCategory = new Map(budgets.map((b) => [b.category, b]));
  const fractionElapsed = daysInMonth > 0 ? daysElapsed / daysInMonth : 1;

  const categories: BudgetPlanCategory[] = [];
  for (const [category, months] of byCategory) {
    const history = historyMonths.map((m) => round2(Math.max(0, months.get(m)?.amount ?? 0)));
    const active = historyMonths.filter((m) => (months.get(m)?.amount ?? 0) > 0);
    const typical = median(history);
    const paymentsPerActiveMonth =
      active.length > 0 ? active.reduce((sum, m) => sum + months.get(m)!.payments, 0) / active.length : 0;
    const kind: BudgetPlanCategory['kind'] = paymentsPerActiveMonth > 3 ? 'flex' : 'bill';

    const spent = round2(months.get(thisMonth)?.amount ?? 0);
    const budget = budgetByCategory.get(category);
    const limit = budget?.monthlyLimit ?? null;

    let projected = spent;
    if (phase === 'current') {
      if (kind === 'bill') {
        // The bill either has landed or is still to come; it does not accrue daily.
        projected = Math.max(spent, typical);
      } else {
        // Blend two views of month-end: this month's own pace extrapolated, and a normal month.
        // Early on the pace is noise (one big payment on the 1st is not a daily habit), so history
        // carries the estimate and the month's own pace takes over as it fills in.
        const paceView = fractionElapsed > 0 ? spent / fractionElapsed : spent;
        const historyView = Math.max(typical, spent);
        const weight = Math.pow(fractionElapsed, 1.5);
        projected = Math.max(spent, weight * paceView + (1 - weight) * historyView);
      }
    } else if (phase === 'future') {
      projected = typical;
    }
    projected = round2(Math.max(projected, 0));

    let status: BudgetHealth = 'unbudgeted';
    if (limit != null) {
      if (spent > limit) status = 'over';
      else if (phase === 'current' && projected > limit * 1.02) status = 'watch';
      else status = 'ok';
    }

    // Skip categories with nothing to say: no budget, nothing spent, nothing typical.
    const recentlyUsed = history.some((h) => h > 0);
    if (limit == null && spent <= 0 && !recentlyUsed) continue;

    // Suggest from the months the category was actually used, so an annual bill does not suggest 0.
    const usedMonths = history.filter((h) => h > 0);
    const suggestedLimit = usedMonths.length >= 2 ? tidyLimit(Math.max(typical, median(usedMonths))) : null;

    categories.push({
      category,
      budgetId: budget?.id ?? null,
      limit,
      spent,
      remaining: limit != null ? round2(limit - spent) : null,
      percentUsed: limit != null && limit > 0 ? round2((spent / limit) * 100) : null,
      typical: round2(typical),
      history,
      suggestedLimit,
      kind,
      projected,
      status,
    });
  }

  // Budgeted first (worst first), then unbudgeted by size.
  const rank: Record<BudgetHealth, number> = { over: 0, watch: 1, ok: 2, unbudgeted: 3 };
  categories.sort(
    (a, b) =>
      rank[a.status] - rank[b.status] ||
      Math.max(b.spent, b.typical) - Math.max(a.spent, a.typical) ||
      a.category.localeCompare(b.category),
  );

  const budgeted = categories.filter((c) => c.limit != null);
  const unbudgeted = categories.filter((c) => c.limit == null);
  const sum = (list: BudgetPlanCategory[], pick: (c: BudgetPlanCategory) => number) =>
    round2(list.reduce((total, c) => total + pick(c), 0));
  const remaining = sum(budgeted, (c) => Math.max(0, c.remaining ?? 0));
  const flexRemaining = sum(budgeted.filter((c) => c.kind === 'flex'), (c) => Math.max(0, c.remaining ?? 0));
  const daysLeft = daysInMonth - daysElapsed + 1; // today still counts

  return {
    year,
    month,
    phase,
    daysInMonth,
    daysElapsed,
    totals: {
      budgeted: sum(budgeted, (c) => c.limit ?? 0),
      spentBudgeted: sum(budgeted, (c) => c.spent),
      spentUnbudgeted: sum(unbudgeted, (c) => c.spent),
      spent: sum(categories, (c) => c.spent),
      projected: sum(categories, (c) => c.projected),
      remaining,
      flexPerDay:
        phase === 'current' && daysLeft > 0 && budgeted.some((c) => c.kind === 'flex')
          ? round2(flexRemaining / daysLeft)
          : null,
      typical: sum(categories, (c) => c.typical),
    },
    categories,
  };
}

/** Budgeted categories only, in the shape the older widgets consume. */
export async function getBudgetStatus(year: number, month: number): Promise<BudgetStatus[]> {
  const plan = await getBudgetPlan(year, month);
  return plan.categories
    .filter((c) => c.limit != null && c.budgetId != null)
    .map((c) => ({
      id: c.budgetId!,
      category: c.category,
      limit: c.limit!,
      spent: c.spent,
      remaining: c.remaining!,
      percentUsed: c.percentUsed ?? 0,
      currency: 'CHF',
    }));
}
