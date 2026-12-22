import { useState } from 'react';
import { useTopMerchants } from '@/hooks/useAnalytics.js';
import { getCategoryColor } from '@/utils/categoryColors.js';
import { formatCurrency } from '@/utils/formatCurrency.js';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';

const DEFAULT_VISIBLE = 10;

interface Props {
  dateFrom: string;
  dateTo: string;
  category?: string | null;
}

export function TopMerchantsSection({ dateFrom, dateTo, category }: Props) {
  const { data: merchants, isLoading } = useTopMerchants(dateFrom, dateTo, category);
  const [showAll, setShowAll] = useState(false);

  if (isLoading) {
    return (
      <div className="flex flex-col gap-2">
        {[1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    );
  }

  if (!merchants || merchants.length === 0) {
    return <div className="flex h-48 items-center justify-center text-sm text-stone-400">No merchant data.</div>;
  }

  const maxAmount = merchants[0]?.amount ?? 1;
  const visible = showAll ? merchants : merchants.slice(0, DEFAULT_VISIBLE);

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-stone-700">
          Top Merchants{category ? ` — ${category}` : ''}
        </h3>
        <span className="text-xs text-stone-400">{merchants.length} merchants</span>
      </div>

      <div className="flex flex-col gap-1.5">
        {visible.map((m, i) => {
          const pct = (m.amount / maxAmount) * 100;
          const color = m.category ? getCategoryColor(m.category) : '#a8a29e';
          return (
            <div key={m.merchant} className="group relative">
              <div className="flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-stone-50 transition-colors">
                <span className="w-5 text-right text-xs font-medium text-stone-400">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium text-stone-800">{m.merchant}</span>
                    <span className="shrink-0 text-sm font-semibold text-stone-900">
                      {formatCurrency(m.amount)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-stone-100">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: `${pct}%`, backgroundColor: color }}
                      />
                    </div>
                    <span className="shrink-0 text-[10px] text-stone-400">
                      {m.count} tx
                    </span>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {merchants.length > DEFAULT_VISIBLE && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setShowAll(!showAll)}
          className="mt-3 text-xs font-medium text-stone-500"
        >
          {showAll ? 'Show less' : `Show all ${merchants.length} merchants`}
        </Button>
      )}
    </div>
  );
}
