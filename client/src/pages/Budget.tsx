import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronLeft, ChevronRight, Pencil, Plus, Sparkles, X } from 'lucide-react';
import { PageLayout } from '@/components/layout/PageLayout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useBudgetPlan, useCreateBudget, useDeleteBudget, useUpdateBudget } from '@/hooks/useBudgets';
import { useDateContext, MONTH_NAMES } from '@/contexts/DateContext';
import { getCategoryColor } from '@/utils/categoryColors';
import { formatCurrency, formatNumber } from '@/utils/formatCurrency';
import { cn } from '@/utils/cn';
import { UpcomingBills } from '@/components/budget/UpcomingBills';
import type { BudgetHealth, BudgetPlan, BudgetPlanCategory } from '@/api/budgets';

const chf = (n: number) => formatCurrency(Math.round(n)).replace(/\.00$/, '');

const STATUS_STYLE: Record<Exclude<BudgetHealth, 'unbudgeted'>, { label: string; chip: string; bar: string }> = {
  ok: { label: 'On track', chip: 'border-sage-200 bg-sage-50 text-sage-700', bar: 'var(--color-sage-500)' },
  watch: { label: 'Heading over', chip: 'border-amber-200 bg-amber-50 text-amber-800', bar: '#c98a2b' },
  over: { label: 'Over', chip: 'border-rose-200 bg-rose-50 text-rose-700', bar: 'var(--color-negative)' },
};

/** Six months of history as bars, with the limit (or the suggestion) drawn across them. */
function HistoryBars({ history, line, color, flagOver = false }: { history: number[]; line: number | null; color: string; flagOver?: boolean }) {
  const w = 72;
  const h = 26;
  const max = Math.max(...history, line ?? 0, 1);
  const barW = w / history.length - 3;
  const y = line != null ? h - (line / max) * h : null;
  return (
    <svg width={w} height={h} role="img" aria-label={`Last ${history.length} months: ${history.map((v) => Math.round(v)).join(', ')}`}>
      {history.map((value, i) => {
        const barH = Math.max((value / max) * h, value > 0 ? 1.5 : 0);
        return (
          <rect
            key={i}
            x={i * (barW + 3)}
            y={h - barH}
            width={barW}
            height={barH}
            rx={1.5}
            fill={flagOver && line != null && value > line ? 'var(--color-negative)' : color}
            opacity={0.3 + 0.7 * ((i + 1) / history.length)}
          />
        );
      })}
      {y != null && <line x1={0} x2={w} y1={y} y2={y} stroke="var(--color-stone-500)" strokeWidth={1} strokeDasharray="3 2" />}
    </svg>
  );
}

/** Spent vs limit, with a tick where spending "should" be today and a ghost of the projection. */
function PaceBar({ item, fractionElapsed, showPace }: { item: BudgetPlanCategory; fractionElapsed: number; showPace: boolean }) {
  const limit = item.limit ?? 0;
  const scale = Math.max(limit, item.spent, showPace ? item.projected : 0, 1);
  const pct = (n: number) => `${Math.min((n / scale) * 100, 100)}%`;
  const style = STATUS_STYLE[item.status === 'unbudgeted' ? 'ok' : item.status];
  return (
    <div className="relative h-2.5 w-full rounded-full bg-stone-200/70">
      {showPace && item.projected > item.spent && (
        <div className="absolute inset-y-0 left-0 rounded-full opacity-25" style={{ width: pct(item.projected), background: style.bar }} />
      )}
      <div className="absolute inset-y-0 left-0 rounded-full transition-all" style={{ width: pct(item.spent), background: style.bar }} />
      {scale > limit && limit > 0 && (
        <div className="absolute -inset-y-1 w-px bg-stone-700" style={{ left: pct(limit) }} title={`Limit ${chf(limit)}`} />
      )}
      {showPace && item.kind === 'flex' && limit > 0 && (
        <div
          className="absolute -inset-y-0.5 w-0.5 rounded bg-stone-900/60"
          style={{ left: pct(limit * fractionElapsed) }}
          title="Where an even pace would be today"
        />
      )}
    </div>
  );
}

function LimitEditor({
  initial,
  onSave,
  onCancel,
  saving,
}: {
  initial: number | null;
  onSave: (limit: number) => void;
  onCancel: () => void;
  saving: boolean;
}) {
  const [value, setValue] = useState(initial != null ? String(initial) : '');
  const parsed = Number(value.replace(/['’\s]/g, ''));
  const valid = Number.isFinite(parsed) && parsed > 0;
  return (
    <form
      className="flex items-center gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onSave(parsed);
      }}
    >
      <span className="text-xs text-stone-500">CHF</span>
      <Input
        autoFocus
        inputMode="decimal"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && onCancel()}
        className="h-7 w-24 text-right tabular-nums"
        aria-label="Monthly limit in CHF"
      />
      <Button type="submit" size="icon-sm" disabled={!valid || saving} aria-label="Save limit">
        <Check />
      </Button>
      <Button type="button" size="icon-sm" variant="ghost" onClick={onCancel} aria-label="Cancel">
        <X />
      </Button>
    </form>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'good' | 'bad' }) {
  return (
    <Card size="sm">
      <CardContent>
        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-stone-500">{label}</p>
        <p
          className={cn(
            'mt-1.5 text-2xl font-semibold tabular-nums tracking-tight text-stone-900',
            tone === 'good' && 'text-[var(--color-positive)]',
            tone === 'bad' && 'text-[var(--color-negative)]',
          )}
        >
          {value}
        </p>
        {sub && <p className="mt-1 text-xs leading-5 text-stone-500">{sub}</p>}
      </CardContent>
    </Card>
  );
}

function headline(plan: BudgetPlan): { text: string; tone: 'good' | 'bad' | 'neutral' } {
  const budgeted = plan.categories.filter((c) => c.limit != null);
  if (budgeted.length === 0) return { text: 'No limits set yet — the suggestions below come from your last six months.', tone: 'neutral' };
  const over = budgeted.filter((c) => c.status === 'over');
  const watch = budgeted.filter((c) => c.status === 'watch');
  const names = (list: BudgetPlanCategory[]) => list.slice(0, 3).map((c) => c.category).join(', ') + (list.length > 3 ? '…' : '');
  if (over.length > 0) return { text: `${over.length} over limit: ${names(over)}.`, tone: 'bad' };
  if (watch.length > 0) return { text: `On current pace ${names(watch)} will go over.`, tone: 'bad' };
  if (plan.phase === 'past') return { text: 'Every budget held this month.', tone: 'good' };
  return { text: 'Every budget is on track.', tone: 'good' };
}

export default function Budget() {
  const { year, month, goBack, goForward } = useDateContext();
  const { data: plan, isLoading, isError } = useBudgetPlan(year, month);
  const createBudget = useCreateBudget();
  const updateBudget = useUpdateBudget();
  const deleteBudget = useDeleteBudget();
  const [editing, setEditing] = useState<string | null>(null);
  const saving = createBudget.isPending || updateBudget.isPending;

  const budgeted = plan?.categories.filter((c) => c.limit != null) ?? [];
  const unbudgeted = plan?.categories.filter((c) => c.limit == null) ?? [];
  const suggestible = unbudgeted.filter((c) => c.suggestedLimit != null && c.suggestedLimit > 0);
  const isCurrent = plan?.phase === 'current';
  const fractionElapsed = plan ? plan.daysElapsed / plan.daysInMonth : 1;

  function save(item: BudgetPlanCategory, limit: number) {
    const done = { onSuccess: () => setEditing(null) };
    if (item.budgetId != null) updateBudget.mutate({ id: item.budgetId, updates: { monthlyLimit: limit } }, done);
    else createBudget.mutate({ category: item.category, monthlyLimit: limit }, done);
  }

  async function adoptAll() {
    for (const item of suggestible) {
      await createBudget.mutateAsync({ category: item.category, monthlyLimit: item.suggestedLimit! });
    }
  }

  const monthNav = (
    <div className="flex items-center gap-1 rounded-full border border-white/80 bg-white/70 p-1 shadow-sm">
      <Button variant="ghost" size="icon-sm" onClick={goBack} aria-label="Previous month">
        <ChevronLeft />
      </Button>
      <span className="min-w-36 text-center text-sm font-medium text-stone-800">
        {MONTH_NAMES[month - 1]} {year}
      </span>
      <Button variant="ghost" size="icon-sm" onClick={goForward} aria-label="Next month">
        <ChevronRight />
      </Button>
    </div>
  );

  const monthStart = `${year}-${String(month).padStart(2, '0')}-01`;
  const monthEnd = `${year}-${String(month).padStart(2, '0')}-${String(new Date(year, month, 0).getDate()).padStart(2, '0')}`;
  const summary = plan ? headline(plan) : null;

  return (
    <PageLayout
      title="Budget"
      eyebrow="Plan"
      description="Limits per category, measured on your personal share of spending — joint costs halved, refunds netted, quarterly bills spread."
      actions={monthNav}
    >
      {isLoading && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28 rounded-[1.5rem]" />
          ))}
        </div>
      )}
      {isError && (
        <Card>
          <CardContent className="text-sm text-rose-700">Could not load the budget for this month.</CardContent>
        </Card>
      )}

      {plan && summary && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat
              label={isCurrent ? 'Left to spend' : plan.phase === 'past' ? 'Left unspent' : 'Budgeted'}
              value={plan.totals.budgeted > 0 ? chf(plan.phase === 'future' ? plan.totals.budgeted : plan.totals.remaining) : '—'}
              tone={plan.totals.budgeted > 0 && plan.phase !== 'future' ? 'good' : undefined}
              sub={
                plan.totals.budgeted === 0
                  ? 'Set a limit below to start'
                  : isCurrent && plan.totals.flexPerDay != null
                    ? `${chf(plan.totals.flexPerDay)} a day in day-to-day categories · ${plan.daysInMonth - plan.daysElapsed + 1} days left`
                    : `of ${chf(plan.totals.budgeted)} budgeted`
              }
            />
            <Stat
              label="Spent in budgets"
              value={chf(plan.totals.spentBudgeted)}
              sub={
                plan.totals.budgeted > 0
                  ? `${Math.round((plan.totals.spentBudgeted / plan.totals.budgeted) * 100)}% of ${chf(plan.totals.budgeted)}${isCurrent ? ` · ${Math.round(fractionElapsed * 100)}% of the month gone` : ''}`
                  : undefined
              }
            />
            <Stat
              label="Outside any budget"
              value={chf(plan.totals.spentUnbudgeted)}
              sub={`${unbudgeted.filter((c) => c.spent > 0).length} categories without a limit`}
            />
            <Stat
              label={isCurrent ? 'Month heading for' : 'Total spending'}
              value={chf(isCurrent ? plan.totals.projected : plan.totals.spent)}
              tone={isCurrent && plan.totals.projected > plan.totals.typical * 1.1 ? 'bad' : undefined}
              sub={`A typical month is ${chf(plan.totals.typical)}`}
            />
          </div>

          {isCurrent && <UpcomingBills />}

          <Card>
            <CardHeader className="border-b">
              <CardTitle className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-600">Budgets</span>
                <span
                  className={cn(
                    'text-sm font-normal',
                    summary.tone === 'good' && 'text-[var(--color-positive)]',
                    summary.tone === 'bad' && 'text-[var(--color-negative)]',
                    summary.tone === 'neutral' && 'text-stone-500',
                  )}
                >
                  {summary.text}
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col divide-y divide-stone-200/70">
              {budgeted.length === 0 && (
                <p className="py-6 text-center text-sm text-stone-500">
                  Pick categories from the list below, or adopt every suggestion in one go.
                </p>
              )}
              {budgeted.map((item) => {
                const style = STATUS_STYLE[item.status as Exclude<BudgetHealth, 'unbudgeted'>];
                const left = item.remaining ?? 0;
                return (
                  <div key={item.category} className="grid items-center gap-x-5 gap-y-2 py-3.5 lg:grid-cols-[minmax(10rem,14rem)_1fr_auto]">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="size-2.5 shrink-0 rounded-full" style={{ background: getCategoryColor(item.category) }} />
                      <Link
                        to={`/transactions?${new URLSearchParams({ category: item.category, dateFrom: monthStart, dateTo: monthEnd }).toString()}`}
                        className="truncate font-medium text-stone-900 hover:underline"
                      >
                        {item.category}
                      </Link>
                      <span className={cn('shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium', style.chip)}>{style.label}</span>
                    </div>

                    <div className="min-w-0">
                      <PaceBar item={item} fractionElapsed={fractionElapsed} showPace={isCurrent} />
                      <div className="mt-1.5 flex flex-wrap justify-between gap-x-4 text-xs text-stone-500">
                        <span className="tabular-nums">
                          <span className="font-medium text-stone-800">{chf(item.spent)}</span> of {chf(item.limit!)}
                          {left >= 0 ? ` · ${chf(left)} left` : ` · ${chf(-left)} over`}
                        </span>
                        <span className="tabular-nums">
                          {isCurrent && item.projected > item.spent + 1 && <>heading for {chf(item.projected)} · </>}
                          typically {chf(item.typical)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-3">
                      <HistoryBars history={item.history} line={item.limit} color={getCategoryColor(item.category)} flagOver />
                      {editing === item.category ? (
                        <LimitEditor initial={item.limit} saving={saving} onSave={(v) => save(item, v)} onCancel={() => setEditing(null)} />
                      ) : (
                        <div className="flex items-center gap-0.5">
                          <Button variant="ghost" size="icon-sm" onClick={() => setEditing(item.category)} aria-label={`Change limit for ${item.category}`}>
                            <Pencil />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            disabled={deleteBudget.isPending}
                            onClick={() => item.budgetId != null && deleteBudget.mutate(item.budgetId)}
                            aria-label={`Remove budget for ${item.category}`}
                          >
                            <X />
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          {unbudgeted.length > 0 && (
            <Card>
              <CardHeader className="border-b">
                <CardTitle className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-600">Without a limit</span>
                  {suggestible.length > 1 && (
                    <Button size="sm" variant="outline" disabled={saving} onClick={() => void adoptAll()}>
                      <Sparkles /> Adopt all {suggestible.length} suggestions
                    </Button>
                  )}
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col divide-y divide-stone-200/70">
                {unbudgeted.map((item) => (
                  <div key={item.category} className="grid items-center gap-x-5 gap-y-2 py-3 sm:grid-cols-[minmax(10rem,14rem)_1fr_auto]">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="size-2.5 shrink-0 rounded-full" style={{ background: getCategoryColor(item.category) }} />
                      {item.category === 'Uncategorized' ? (
                        <Link to="/review" className="truncate font-medium text-stone-900 underline decoration-dotted underline-offset-4">
                          Uncategorized
                        </Link>
                      ) : (
                        <span className="truncate font-medium text-stone-900">{item.category}</span>
                      )}
                    </div>
                    <p className="text-xs tabular-nums text-stone-500">
                      <span className="font-medium text-stone-800">{chf(item.spent)}</span> this month · typically {chf(item.typical)}
                      {item.category === 'Uncategorized' && item.spent > 0 && ' · categorise these in the Review Inbox'}
                    </p>
                    <div className="flex items-center justify-end gap-3">
                      <HistoryBars history={item.history} line={item.suggestedLimit} color={getCategoryColor(item.category)} />
                      {editing === item.category ? (
                        <LimitEditor initial={item.suggestedLimit} saving={saving} onSave={(v) => save(item, v)} onCancel={() => setEditing(null)} />
                      ) : item.category === 'Uncategorized' ? (
                        <span className="w-32" />
                      ) : (
                        <div className="flex w-32 justify-end gap-1">
                          {item.suggestedLimit != null && item.suggestedLimit > 0 && (
                            <Button size="sm" variant="outline" disabled={saving} onClick={() => save(item, item.suggestedLimit!)} title="Set the suggested limit">
                              <Plus /> {formatNumber(item.suggestedLimit, 0)}
                            </Button>
                          )}
                          <Button variant="ghost" size="icon-sm" onClick={() => setEditing(item.category)} aria-label={`Set your own limit for ${item.category}`}>
                            <Pencil />
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          <p className="px-1 text-xs leading-6 text-stone-500">
            "Typically" is the median of the previous six months. Suggested limits round that up. Categories paid in a few
            large payments (insurance, tax, mortgage) are judged on the total only; day-to-day categories also show where an even
            pace would be today.
          </p>
        </>
      )}
    </PageLayout>
  );
}
