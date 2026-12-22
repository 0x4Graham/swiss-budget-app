import { TrendingDown, TrendingUp, ArrowDownUp, Receipt } from 'lucide-react';
import { useMonthlySummary } from '@/hooks/useAnalytics.js';
import { formatCurrency } from '@/utils/formatCurrency.js';
import { cn } from '@/utils/cn.js';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

interface Props {
  dateFrom: string;
  dateTo: string;
}

export function MonthlySummaryCards({ dateFrom, dateTo }: Props) {
  const { data: summary, isLoading } = useMonthlySummary(dateFrom, dateTo);

  if (isLoading) {
    return (
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-24 rounded-2xl" />
        ))}
      </div>
    );
  }

  if (!summary) return null;

  const savingsRate = summary.totalIncome > 0
    ? ((summary.netSavings / summary.totalIncome) * 100)
    : 0;

  const cards = [
    {
      label: 'Total Spent',
      value: formatCurrency(summary.totalSpending),
      icon: TrendingDown,
      color: 'text-rose-600',
      bg: 'bg-rose-50',
    },
    {
      label: 'Total Income',
      value: formatCurrency(summary.totalIncome),
      icon: TrendingUp,
      color: 'text-emerald-600',
      bg: 'bg-emerald-50',
    },
    {
      label: 'Net Savings',
      value: formatCurrency(summary.netSavings),
      sub: summary.totalIncome > 0 ? `${savingsRate >= 0 ? '+' : ''}${savingsRate.toFixed(1)}% rate` : undefined,
      icon: ArrowDownUp,
      color: summary.netSavings >= 0 ? 'text-emerald-600' : 'text-rose-600',
      bg: summary.netSavings >= 0 ? 'bg-emerald-50' : 'bg-rose-50',
    },
    {
      label: 'Transactions',
      value: summary.transactionCount.toLocaleString('de-CH'),
      sub: summary.transactionCount > 0 ? `avg ${formatCurrency(summary.avgTransaction)}` : undefined,
      icon: Receipt,
      color: 'text-stone-600',
      bg: 'bg-stone-50',
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {cards.map((card) => (
        <Card key={card.label}>
          <CardContent className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-stone-400">{card.label}</p>
              <p className="mt-2 text-xl font-bold text-stone-900">{card.value}</p>
              {card.sub && (
                <p className="mt-0.5 text-xs text-stone-400">{card.sub}</p>
              )}
            </div>
            <div className={cn('rounded-lg p-1.5', card.bg)}>
              <card.icon className={cn('size-3.5', card.color)} />
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
