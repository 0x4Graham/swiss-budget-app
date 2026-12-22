import { useMemo } from 'react';
import { useFxImpact } from '@/hooks/useAnalytics.js';
import { formatCurrency, formatNumber } from '@/utils/formatCurrency.js';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';

const CURRENCY_COLORS: Record<string, string> = {
  CHF: '#44403c',
  EUR: '#5b7fa5',
  USD: '#4a7c59',
  GBP: '#8b6e8e',
  ZAR: '#c4923a',
};

function getCurrencyColor(currency: string): string {
  return CURRENCY_COLORS[currency] ?? '#a8a29e';
}

interface Props {
  dateFrom: string;
  dateTo: string;
}

export function FxImpactSection({ dateFrom, dateTo }: Props) {
  const { data: items, isLoading } = useFxImpact(dateFrom, dateTo);

  const totalFxCost = useMemo(() => {
    if (!items || items.length === 0) return 0;
    return items.reduce((sum, item) => sum + item.fxCostChf, 0);
  }, [items]);

  if (isLoading) {
    return (
      <div className="flex flex-col gap-2">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    );
  }

  if (!items || items.length === 0) {
    return <div className="flex h-48 items-center justify-center text-sm text-stone-400">No FX transactions in this period.</div>;
  }

  const isSaving = totalFxCost < 0;
  const costLabel = isSaving ? 'saved' : 'overpaid';

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-stone-700">FX Impact</h3>
        <span className="text-xs text-stone-400">{items.length} currencies</span>
      </div>

      {/* Summary line */}
      <div className="mb-5 rounded-xl border border-stone-100 bg-stone-50/60 px-4 py-3">
        <div className="flex items-center justify-between">
          <span className="text-sm text-stone-600">Total FX cost</span>
          <span className={`text-sm font-semibold ${isSaving ? 'text-emerald-600' : 'text-red-600'}`}>
            {isSaving ? '-' : '+'}{formatCurrency(Math.abs(totalFxCost))} {costLabel}
          </span>
        </div>
      </div>

      {/* Currency table */}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Currency</TableHead>
            <TableHead className="text-right">Txns</TableHead>
            <TableHead className="text-right">Original</TableHead>
            <TableHead className="text-right">Rate (eff/mid)</TableHead>
            <TableHead className="text-right">FX Cost</TableHead>
            <TableHead className="text-right">Markup</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => {
            const isOverpaid = item.fxCostChf > 0.005;
            const isSaved = item.fxCostChf < -0.005;
            const costColor = isSaved ? 'text-emerald-600' : isOverpaid ? 'text-red-600' : 'text-stone-500';

            return (
              <TableRow key={item.currency}>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <span
                      className="inline-block size-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: getCurrencyColor(item.currency) }}
                    />
                    <span className="text-sm font-medium text-stone-800">{item.currency}</span>
                  </div>
                </TableCell>
                <TableCell className="text-right text-sm text-stone-600">{item.transactionCount}</TableCell>
                <TableCell className="text-right text-sm text-stone-600">
                  {formatNumber(item.totalOriginal, 0)}
                </TableCell>
                <TableCell className="text-right">
                  <span className="text-sm text-stone-700">{formatNumber(item.avgRatePaid, 4)}</span>
                  <span className="text-xs text-stone-400"> / {formatNumber(item.midMarketRate, 4)}</span>
                </TableCell>
                <TableCell className={`text-right text-sm font-semibold ${costColor}`}>
                  {item.fxCostChf >= 0 ? '+' : ''}{formatNumber(item.fxCostChf, 2)}
                </TableCell>
                <TableCell className={`text-right text-xs font-medium ${costColor}`}>
                  {item.fxCostPct >= 0 ? '+' : ''}{item.fxCostPct.toFixed(2)}%
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
