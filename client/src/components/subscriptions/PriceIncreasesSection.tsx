import { TrendingUp } from 'lucide-react';
import { usePriceIncreases } from '@/hooks/useSubscriptions';
import { formatCurrency } from '@/utils/formatCurrency';
import { Skeleton } from '@/components/ui/skeleton';

export function PriceIncreasesSection() {
  const { data, isLoading } = usePriceIncreases();

  if (isLoading) {
    return (
      <div className="flex h-48 items-center justify-center">
        <Skeleton className="size-5 rounded-full" />
      </div>
    );
  }

  if (!data || data.length === 0) {
    return (
      <div className="flex h-48 flex-col items-center justify-center gap-2 text-sm text-stone-400">
        <TrendingUp className="size-5" />
        No price increases detected
      </div>
    );
  }

  return (
    <div>
      <h3 className="mb-4 text-sm font-semibold text-stone-700">Price Increases</h3>
      <div className="flex flex-col gap-2.5">
        {data.map((item) => (
          <div
            key={item.id}
            className="flex items-center justify-between rounded-xl bg-amber-50/60 px-4 py-3"
          >
            <div>
              <p className="text-sm font-medium text-stone-700">{item.merchantName}</p>
              {item.priceChangeDate && (
                <p className="text-xs text-stone-400">
                  Changed{' '}
                  {new Date(item.priceChangeDate).toLocaleDateString('de-CH', {
                    month: 'short',
                    year: 'numeric',
                  })}
                </p>
              )}
            </div>
            <div className="text-right">
              <div className="flex items-center gap-1.5 text-sm">
                <span className="text-stone-400 line-through tabular-nums">
                  {formatCurrency(item.previousAmount)}
                </span>
                <span className="text-stone-400">&rarr;</span>
                <span className="font-medium text-stone-700 tabular-nums">
                  {formatCurrency(item.currentAmount)}
                </span>
              </div>
              <p className="mt-0.5 text-xs font-semibold text-amber-700">
                +{item.changePercent.toFixed(1)}%
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
