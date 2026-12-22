import { Repeat, TrendingUp, AlertTriangle, BarChart3 } from 'lucide-react';
import { formatCurrency } from '@/utils/formatCurrency';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { SubscriptionStats } from '@/api/subscriptions';

interface Props {
  stats: SubscriptionStats | undefined;
  isLoading: boolean;
}

const CARDS = [
  {
    key: 'monthly',
    label: 'Monthly Recurring',
    icon: Repeat,
    getValue: (s: SubscriptionStats) => formatCurrency(s.monthlyRecurring),
    sublabel: (s: SubscriptionStats) => `${s.activeCount} active`,
    color: 'text-sage-700',
    bg: 'bg-sage-50',
  },
  {
    key: 'active',
    label: 'Active Subscriptions',
    icon: BarChart3,
    getValue: (s: SubscriptionStats) => String(s.activeCount),
    sublabel: () => 'tracked',
    color: 'text-blue-700',
    bg: 'bg-blue-50',
  },
  {
    key: 'creep',
    label: 'Price Creep',
    icon: AlertTriangle,
    getValue: (s: SubscriptionStats) => `+${formatCurrency(s.priceCreepTotal)}`,
    sublabel: () => '/month from increases',
    color: 'text-amber-700',
    bg: 'bg-amber-50',
  },
  {
    key: 'yoy',
    label: 'Year over Year',
    icon: TrendingUp,
    getValue: (s: SubscriptionStats) =>
      `${s.yoyChangePercent >= 0 ? '+' : ''}${s.yoyChangePercent.toFixed(1)}%`,
    sublabel: () => 'change',
    color: 'text-stone-700',
    bg: 'bg-stone-50',
  },
] as const;

export function StatCards({ stats, isLoading }: Props) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {CARDS.map((card) => {
        const Icon = card.icon;
        return (
          <Card key={card.key} className="p-5">
            <CardContent className="p-0">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-stone-500">{card.label}</span>
                <div className={`rounded-lg ${card.bg} p-2`}>
                  <Icon className={`size-4 ${card.color}`} />
                </div>
              </div>
              {isLoading || !stats ? (
                <Skeleton className="mt-3 h-8 w-24" />
              ) : (
                <>
                  <p className="mt-3 text-2xl font-semibold tracking-tight text-stone-800">
                    {card.getValue(stats)}
                  </p>
                  <p className="mt-1 text-xs text-stone-400">{card.sublabel(stats)}</p>
                </>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
