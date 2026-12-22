import { useNavigate } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Circle, Minus, TrendingDown, TrendingUp } from 'lucide-react';
import { PageLayout } from '@/components/layout/PageLayout.js';
import { useMonthly, useMonthlyReconciliation, useMonthlyTrend } from '@/hooks/useMonthly.js';
import { useBudgetStatus } from '@/hooks/useBudgets.js';
import { SpendingByCategorySection } from '@/components/analytics/SpendingByCategorySection.js';
import { IncomeVsSpending } from '@/components/charts/IncomeVsSpending.js';
import { formatCurrency } from '@/utils/formatCurrency.js';
import { cn } from '@/utils/cn.js';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useDateContext, MONTH_NAMES } from '@/contexts/DateContext';
import { InsightsPanel } from '@/components/insights/InsightsPanel';
import type { AccountReconciliation, MonthlyCloseChecklistItem, MonthlyReconciliation } from '@/api/monthly.js';

// -------------------------
// Constants
// -------------------------
const CURRENT_YEAR = new Date().getFullYear();
const YEAR_OPTIONS = Array.from({ length: 5 }, (_, i) => CURRENT_YEAR - i);

// -------------------------
// Metric Card
// -------------------------
interface MetricCardProps {
  label: string;
  value: string;
  trend?: number | null;
  trendLabel?: string;
  highlight?: 'green' | 'red' | 'neutral';
  suffix?: string;
  onClick?: () => void;
}

function MetricCard({ label, value, trend, trendLabel, highlight = 'neutral', suffix, onClick }: MetricCardProps) {
  const highlightClass =
    highlight === 'green'
      ? 'text-emerald-700'
      : highlight === 'red'
        ? 'text-rose-700'
        : 'text-stone-900';

  const TrendIcon =
    trend === null || trend === undefined
      ? Minus
      : trend > 0
        ? TrendingUp
        : trend < 0
          ? TrendingDown
          : Minus;

  const trendColor =
    trend === null || trend === undefined
      ? 'text-stone-400'
      : trend > 0
        ? 'text-emerald-600'
        : trend < 0
          ? 'text-rose-500'
          : 'text-stone-400';

  return (
    <Card
      className={cn(
        'transition-shadow hover:shadow-md text-left',
        onClick && 'cursor-pointer hover:border-stone-300',
      )}
      onClick={onClick}
    >
      <CardContent className="px-5 py-5">
        <p className="mb-1 text-xs font-medium uppercase tracking-wider text-stone-400">{label}</p>
        <p className={cn('text-2xl font-semibold', highlightClass)}>
          {value}
          {suffix && <span className="ml-1 text-sm font-normal text-stone-400">{suffix}</span>}
        </p>
        {(trend !== null && trend !== undefined && trendLabel) && (
          <div className={cn('mt-2 flex items-center gap-1 text-xs', trendColor)}>
            <TrendIcon size={12} />
            <span>{trendLabel}</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// -------------------------
// Budget Progress Bar
// -------------------------
interface BudgetProgressProps {
  category: string;
  limit: number;
  spent: number;
  remaining: number;
  percentUsed: number;
}

function BudgetProgress({ category, limit, spent, remaining, percentUsed }: BudgetProgressProps) {
  const clamped = Math.min(percentUsed, 100);
  const isOver = percentUsed > 100;
  const barColor = isOver
    ? 'bg-rose-400'
    : percentUsed >= 80
      ? 'bg-amber-400'
      : 'bg-emerald-400';

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-medium text-stone-700">{category}</span>
        <span className={cn('text-xs font-semibold', isOver ? 'text-rose-600' : 'text-stone-500')}>
          {formatCurrency(spent)} / {formatCurrency(limit)}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-100">
        <div
          className={cn('h-full rounded-full transition-all', barColor)}
          style={{ width: `${clamped}%` }}
        />
      </div>
      <div className="flex justify-between">
        <span className="text-xs text-stone-400">{percentUsed.toFixed(0)}% used</span>
        <span className={cn('text-xs', remaining >= 0 ? 'text-stone-400' : 'text-rose-500')}>
          {remaining >= 0 ? `${formatCurrency(remaining)} left` : `${formatCurrency(Math.abs(remaining))} over`}
        </span>
      </div>
    </div>
  );
}

// -------------------------
// Section Card
// -------------------------
function SectionCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-semibold uppercase tracking-wider text-stone-400">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {children}
      </CardContent>
    </Card>
  );
}

function ChecklistIcon({ status }: { status: MonthlyCloseChecklistItem['status'] }) {
  if (status === 'done') return <CheckCircle2 className="size-4 text-emerald-600" />;
  if (status === 'warning') return <AlertTriangle className="size-4 text-amber-600" />;
  return <Circle className="size-4 text-rose-600" />;
}

function statusLabel(status: AccountReconciliation['status']) {
  if (status === 'ok') return 'Clean';
  if (status === 'warning') return 'Check';
  return 'Needs attention';
}

function statusClass(status: AccountReconciliation['status']) {
  if (status === 'ok') return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  if (status === 'warning') return 'border-amber-200 bg-amber-50 text-amber-700';
  return 'border-rose-200 bg-rose-50 text-rose-700';
}

function formatOptionalAmount(value: number | null, currency: string) {
  if (value === null) return 'Not set';
  return formatCurrency(value, currency);
}

function MonthlyClosePanel({
  reconciliation,
  isLoading,
  onNavigate,
}: {
  reconciliation?: MonthlyReconciliation;
  isLoading: boolean;
  onNavigate: (url: string) => void;
}) {
  if (isLoading) {
    return (
      <SectionCard title="Monthly Close">
        <div className="grid gap-5 lg:grid-cols-[0.85fr_1.15fr]">
          <div className="flex flex-col gap-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-14 rounded-lg" />
            ))}
          </div>
          <Skeleton className="h-64 rounded-xl" />
        </div>
      </SectionCard>
    );
  }

  if (!reconciliation) return null;

  return (
    <SectionCard title="Monthly Close">
      <div className="grid gap-5 lg:grid-cols-[0.85fr_1.15fr]">
        <div className="flex flex-col gap-3">
          {reconciliation.checklist.map((item) => (
            <button
              key={item.id}
              type="button"
              className="flex min-h-14 items-start gap-3 rounded-lg border border-stone-200 px-3 py-3 text-left transition-colors hover:bg-stone-50"
              onClick={() => item.actionUrl && onNavigate(item.actionUrl)}
            >
              <ChecklistIcon status={item.status} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-stone-800">{item.label}</span>
                <span className="mt-0.5 block text-xs leading-5 text-stone-500">{item.detail}</span>
              </span>
            </button>
          ))}
        </div>

        <div className="min-w-0">
          <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <p className="text-xs uppercase tracking-wider text-stone-400">Transactions</p>
              <p className="text-lg font-semibold text-stone-900">{reconciliation.transactionCount}</p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wider text-stone-400">Unlinked</p>
              <p className={cn('text-lg font-semibold', reconciliation.unlinkedTransactionCount > 0 ? 'text-rose-700' : 'text-stone-900')}>
                {reconciliation.unlinkedTransactionCount}
              </p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wider text-stone-400">Uncategorized</p>
              <p className={cn('text-lg font-semibold', reconciliation.uncategorizedCount > 0 ? 'text-rose-700' : 'text-stone-900')}>
                {reconciliation.uncategorizedCount}
              </p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wider text-stone-400">FX gaps</p>
              <p className={cn('text-lg font-semibold', reconciliation.missingChfCount > 0 ? 'text-amber-700' : 'text-stone-900')}>
                {reconciliation.missingChfCount}
              </p>
            </div>
          </div>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Account</TableHead>
                <TableHead className="text-right">Opening</TableHead>
                <TableHead className="text-right">Movement</TableHead>
                <TableHead className="text-right">Closing</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {reconciliation.accounts.map((account) => (
                <TableRow key={account.accountId}>
                  <TableCell>
                    <div className="font-medium text-stone-800">{account.name}</div>
                    <div className="text-xs text-stone-400">
                      {account.source} · {account.transactionCount} tx
                    </div>
                  </TableCell>
                  <TableCell className="text-right text-stone-600">
                    {formatOptionalAmount(account.estimatedOpeningBalance, account.currency)}
                  </TableCell>
                  <TableCell className={cn('text-right font-medium', account.monthNet >= 0 ? 'text-emerald-700' : 'text-rose-700')}>
                    {formatCurrency(account.monthNet, account.currency)}
                  </TableCell>
                  <TableCell className="text-right text-stone-900">
                    {formatOptionalAmount(account.estimatedClosingBalance, account.currency)}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className={statusClass(account.status)}>
                      {statusLabel(account.status)}
                    </Badge>
                    {account.notes.length > 0 && (
                      <div className="mt-1 max-w-44 truncate text-xs text-stone-400" title={account.notes.join(', ')}>
                        {account.notes[0]}
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </SectionCard>
  );
}

// -------------------------
// Main Page
// -------------------------
export default function MonthlyOverview() {
  const { year, month, setYear, setMonth, goBack, goForward, isCurrentMonth } = useDateContext();

  // Previous month for trend
  const prevMonthNum = month === 1 ? 12 : month - 1;
  const prevMonthYear = month === 1 ? year - 1 : year;

  const { data: summary, isLoading: summaryLoading } = useMonthly(year, month);
  const { data: prevSummary } = useMonthly(prevMonthYear, prevMonthNum);
  const { data: trend, isLoading: trendLoading } = useMonthlyTrend(12);
  const { data: reconciliation, isLoading: reconciliationLoading } = useMonthlyReconciliation(year, month);
  const { data: budgetStatus, isLoading: budgetsLoading } = useBudgetStatus(year, month);

  // Trend indicator helpers
  function incomeTrend(): { delta: number; label: string } | null {
    // A month in progress against a full month is not a comparison.
    if (!summary || !prevSummary || isCurrentMonth) return null;
    const delta = summary.totalIncome - prevSummary.totalIncome;
    const pct = prevSummary.totalIncome > 0 ? (delta / prevSummary.totalIncome) * 100 : 0;
    return { delta, label: `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}% vs prev month` };
  }

  function spendingTrend(): { delta: number; label: string } | null {
    // A month in progress against a full month is not a comparison.
    if (!summary || !prevSummary || isCurrentMonth) return null;
    const delta = summary.totalSpending - prevSummary.totalSpending;
    const pct = prevSummary.totalSpending > 0 ? (delta / prevSummary.totalSpending) * 100 : 0;
    return { delta: -delta, label: `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}% vs prev month` };
  }

  function savingsTrend(): { delta: number; label: string } | null {
    // A month in progress against a full month is not a comparison.
    if (!summary || !prevSummary || isCurrentMonth) return null;
    const delta = summary.totalSaved - prevSummary.totalSaved;
    return { delta, label: `${formatCurrency(Math.abs(delta))} ${delta >= 0 ? 'more' : 'less'} than prev` };
  }

  const incomeT = incomeTrend();
  const spendingT = spendingTrend();
  const savingsT = savingsTrend();

  const isLoading = summaryLoading;
  const navigate = useNavigate();

  // Build date range for the selected month (for clickable cards)
  const paddedMonth = String(month).padStart(2, '0');
  const dateFrom = `${year}-${paddedMonth}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const dateTo = `${year}-${paddedMonth}-${String(lastDay).padStart(2, '0')}`;

  function navigateToTransactions(transactionType?: string) {
    const params = new URLSearchParams();
    params.set('dateFrom', dateFrom);
    params.set('dateTo', dateTo);
    if (transactionType) params.set('transactionType', transactionType);
    navigate(`/transactions?${params.toString()}`);
  }

  return (
    <PageLayout
      title="Monthly Overview"
      description="Income, spending, and savings breakdown"
    >
      <div className="flex flex-col gap-6">
        {/* Month Navigator */}
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="icon"
            onClick={goBack}
            aria-label="Previous month"
          >
            <ChevronLeft size={16} />
          </Button>

          <div className="flex items-center gap-2">
            <Select
              value={String(month)}
              onValueChange={(val) => setMonth(Number(val))}
            >
              <SelectTrigger className="w-[140px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MONTH_NAMES.map((name, idx) => (
                  <SelectItem key={name} value={String(idx + 1)}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={String(year)}
              onValueChange={(val) => setYear(Number(val))}
            >
              <SelectTrigger className="w-[90px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {YEAR_OPTIONS.map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Button
            variant="outline"
            size="icon"
            onClick={goForward}
            aria-label="Next month"
          >
            <ChevronRight size={16} />
          </Button>
        </div>

        {/* Metric Cards */}
        {isLoading ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-24 rounded-2xl" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            <MetricCard
              label="Income"
              value={formatCurrency(summary?.totalIncome ?? 0)}
              trend={incomeT?.delta}
              trendLabel={incomeT?.label ?? undefined}
              highlight="green"
              onClick={() => navigateToTransactions('income')}
            />
            <MetricCard
              label="Spending"
              value={formatCurrency(summary?.totalSpending ?? 0)}
              trend={spendingT?.delta}
              trendLabel={spendingT?.label ?? undefined}
              highlight={(summary?.totalSpending ?? 0) > (summary?.totalIncome ?? 0) ? 'red' : 'neutral'}
              onClick={() => navigateToTransactions('spending')}
            />
            <MetricCard
              label="Saved"
              value={formatCurrency(summary?.totalSaved ?? 0)}
              trend={savingsT?.delta}
              trendLabel={savingsT?.label ?? undefined}
              highlight={(summary?.totalSaved ?? 0) >= 0 ? 'green' : 'red'}
              onClick={() => navigateToTransactions()}
            />
            <MetricCard
              label="Savings Rate"
              value={`${(summary?.savingsRate ?? 0).toFixed(1)}`}
              suffix="%"
              highlight={(summary?.savingsRate ?? 0) >= 20 ? 'green' : (summary?.savingsRate ?? 0) < 0 ? 'red' : 'neutral'}
            />
            <MetricCard
              label="Invested"
              value={formatCurrency(summary?.totalInvested ?? 0)}
              highlight="green"
              onClick={() => navigateToTransactions('investment')}
            />
          </div>
        )}

        {/* Insights */}
        <InsightsPanel year={year} month={month} />

        <MonthlyClosePanel
          reconciliation={reconciliation}
          isLoading={reconciliationLoading}
          onNavigate={navigate}
        />

        {/* Two-column: charts */}
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Spending by Category */}
          <SectionCard title="Spending by Category">
            <SpendingByCategorySection dateFrom={dateFrom} dateTo={dateTo} />
          </SectionCard>

          {/* Budget Progress */}
          <SectionCard title="Budget Progress">
            {budgetsLoading ? (
              <div className="flex flex-col gap-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-10 rounded-lg" />
                ))}
              </div>
            ) : !budgetStatus || budgetStatus.length === 0 ? (
              <div className="flex h-32 items-center justify-center text-sm text-stone-400">
                No budgets configured. Add budgets to track your spending.
              </div>
            ) : (
              <div className="flex flex-col gap-5">
                {budgetStatus.map((b) => (
                  <BudgetProgress
                    key={b.id}
                    category={b.category}
                    limit={b.limit}
                    spent={b.spent}
                    remaining={b.remaining}
                    percentUsed={b.percentUsed}
                  />
                ))}
              </div>
            )}
          </SectionCard>
        </div>

        {/* 12-Month Trend */}
        <SectionCard title="12-Month Income vs Spending">
          {trendLoading ? (
            <Skeleton className="h-64 rounded-xl" />
          ) : (
            <IncomeVsSpending data={trend ?? []} />
          )}
        </SectionCard>
      </div>
    </PageLayout>
  );
}
