import { useCategoryBreakdown } from '@/hooks/useSubscriptions';
import { formatCurrency } from '@/utils/formatCurrency';
import { getCategoryColor } from '@/utils/categoryColors';
import { Skeleton } from '@/components/ui/skeleton';
import { Separator } from '@/components/ui/separator';

export function CategoryBreakdownSection() {
  const { data, isLoading } = useCategoryBreakdown();

  if (isLoading) {
    return (
      <div className="flex h-48 items-center justify-center">
        <Skeleton className="size-5 rounded-full" />
      </div>
    );
  }

  if (!data || data.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center text-sm text-stone-400">
        No category data
      </div>
    );
  }

  const total = data.reduce((sum, d) => sum + d.monthlyAmount, 0);

  return (
    <div>
      <h3 className="mb-4 text-sm font-semibold text-stone-700">By Category</h3>

      {/* Stacked bar */}
      <div className="mb-5 flex h-3 overflow-hidden rounded-full">
        {data.map((cat) => (
          <div
            key={cat.category}
            className="transition-all duration-300"
            style={{
              width: `${cat.percent}%`,
              backgroundColor: getCategoryColor(cat.category),
            }}
          />
        ))}
      </div>

      {/* Category rows */}
      <div className="flex flex-col gap-2.5">
        {data.map((cat) => (
          <div key={cat.category} className="flex items-center justify-between text-sm">
            <div className="flex items-center gap-2.5">
              <div
                className="size-2.5 rounded-full"
                style={{ backgroundColor: getCategoryColor(cat.category) }}
              />
              <span className="text-stone-600">{cat.category}</span>
              <span className="text-xs text-stone-400">({cat.count})</span>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs text-stone-400">{cat.percent}%</span>
              <span className="font-medium text-stone-700 tabular-nums">
                {formatCurrency(cat.monthlyAmount)}
              </span>
            </div>
          </div>
        ))}

        <Separator />

        <div className="flex items-center justify-between text-sm font-semibold">
          <span className="text-stone-700">Total</span>
          <span className="text-stone-800 tabular-nums">{formatCurrency(total)}</span>
        </div>
      </div>
    </div>
  );
}
