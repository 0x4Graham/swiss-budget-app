import { useState, useMemo } from 'react';
import { useMonthlyTrend } from '@/hooks/useMonthly';
import { formatCurrency } from '@/utils/formatCurrency';
import { cn } from '@/utils/cn';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Skeleton } from '@/components/ui/skeleton';
import type { MonthlySummary } from '@/api/monthly';

const WINDOWS = [
  { key: '3', label: '3M', months: 3 },
  { key: '6', label: '6M', months: 6 },
  { key: '9', label: '9M', months: 9 },
  { key: '12', label: '12M', months: 12 },
] as const;

interface Totals {
  income: number;
  invested: number;
  expenses: number;
  saved: number;
  savingsRate: number;
  monthCount: number;
}

function aggregate(data: MonthlySummary[], windowMonths: number): Totals {
  // Take the last N months from the trend data
  const slice = data.slice(-windowMonths);
  let income = 0;
  let invested = 0;
  let expenses = 0;

  for (const m of slice) {
    income += m.totalIncome;
    invested += m.totalInvested;
    expenses += m.totalSpending;
  }

  const saved = income - expenses;
  const savingsRate = income > 0 ? (saved / income) * 100 : 0;

  return { income, invested, expenses, saved, savingsRate, monthCount: slice.length };
}

interface MetricProps {
  label: string;
  value: string;
  monthly?: string;
  accent?: 'green' | 'red' | 'stone';
}

function Metric({ label, value, monthly, accent = 'stone' }: MetricProps) {
  const color = accent === 'green' ? 'text-emerald-700' : accent === 'red' ? 'text-rose-600' : 'text-stone-900';
  return (
    <div className="flex flex-col">
      <span className="text-xs font-medium uppercase tracking-wider text-stone-400">{label}</span>
      <span className={cn('mt-1 text-lg font-semibold tabular-nums', color)}>{value}</span>
      {monthly && <span className="text-xs text-stone-400">{monthly}/mo avg</span>}
    </div>
  );
}

export function PeriodSnapshots() {
  const [window, setWindow] = useState<string>('3');
  const { data: trend, isLoading } = useMonthlyTrend(12);

  const windowMonths = WINDOWS.find((w) => w.key === window)?.months ?? 3;

  const totals = useMemo(() => {
    if (!trend || trend.length === 0) return null;
    return aggregate(trend, windowMonths);
  }, [trend, windowMonths]);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-semibold uppercase tracking-wider text-stone-400">
          Period Summary
        </CardTitle>
        <ToggleGroup
          type="single"
          value={window}
          onValueChange={(v) => { if (v) setWindow(v); }}
          className="rounded-lg border border-stone-200 bg-white p-0.5"
        >
          {WINDOWS.map((w) => (
            <ToggleGroupItem
              key={w.key}
              value={w.key}
              className="rounded-md px-2.5 py-1 text-xs font-medium"
            >
              {w.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </CardHeader>
      <CardContent>
        {isLoading || !totals ? (
          <div className="grid grid-cols-2 gap-6 sm:grid-cols-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-16" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-6 sm:grid-cols-5">
            <Metric
              label="Total Income"
              value={formatCurrency(totals.income)}
              monthly={formatCurrency(totals.income / totals.monthCount)}
              accent="green"
            />
            <Metric
              label="Total Invested"
              value={formatCurrency(totals.invested)}
              monthly={formatCurrency(totals.invested / totals.monthCount)}
              accent="green"
            />
            <Metric
              label="Total Expenses"
              value={formatCurrency(totals.expenses)}
              monthly={formatCurrency(totals.expenses / totals.monthCount)}
              accent={totals.expenses > totals.income ? 'red' : 'stone'}
            />
            <Metric
              label="Total Saved"
              value={formatCurrency(totals.saved)}
              monthly={formatCurrency(totals.saved / totals.monthCount)}
              accent={totals.saved >= 0 ? 'green' : 'red'}
            />
            <Metric
              label="Savings Rate"
              value={`${totals.savingsRate.toFixed(1)}%`}
              accent={totals.savingsRate >= 20 ? 'green' : totals.savingsRate < 0 ? 'red' : 'stone'}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
