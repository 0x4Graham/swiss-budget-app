import { cn } from '@/utils/cn';
import { Badge } from '@/components/ui/badge';
import { formatCurrency, formatPercent } from '@/utils/formatCurrency';
import { getPriceFreshness } from '@/hooks/useLivePrices';

interface LivePriceBadgeProps {
  price: number | null;
  changePercent: number | null;
  currency?: string;
  priceUpdatedAt?: string | null;
  showStaleIndicator?: boolean;
  className?: string;
}

export function LivePriceBadge({
  price,
  changePercent,
  currency = 'USD',
  priceUpdatedAt,
  showStaleIndicator = true,
  className,
}: LivePriceBadgeProps) {
  const { isStale, minutesOld } = getPriceFreshness(priceUpdatedAt ?? null);

  if (price === null) {
    return (
      <span className={cn('text-xs text-stone-400 italic', className)}>No price</span>
    );
  }

  const isPositive = (changePercent ?? 0) >= 0;

  return (
    <div className={cn('flex flex-col items-end gap-0.5', className)}>
      <span className="text-sm font-medium tabular-nums text-stone-800">
        {formatCurrency(price, currency)}
      </span>

      {changePercent !== null && (
        <Badge
          variant="ghost"
          className={cn(
            'text-xs font-medium tabular-nums px-1 h-auto',
            isPositive ? 'text-emerald-600' : 'text-red-500',
          )}
        >
          {formatPercent(changePercent)}
        </Badge>
      )}

      {showStaleIndicator && isStale && minutesOld !== null && (
        <span className="text-[10px] text-amber-500" title={`Price is ${minutesOld} min old`}>
          {minutesOld}m ago
        </span>
      )}
    </div>
  );
}
