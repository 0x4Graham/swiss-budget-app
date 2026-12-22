import { useMemo } from 'react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { useCurrencyBreakdown } from '@/hooks/useAnalytics.js';
import { formatCurrency } from '@/utils/formatCurrency.js';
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

interface TooltipPayloadItem {
  payload: { currency: string; amountChf: number; amount: number; count: number; pct: number };
}

function CustomTooltip({ active, payload }: { active?: boolean; payload?: TooltipPayloadItem[] }) {
  if (!active || !payload || payload.length === 0) return null;
  const d = payload[0]!.payload;
  return (
    <div className="rounded-lg border border-stone-200 bg-white px-4 py-3 shadow-md">
      <p className="mb-1 text-xs font-semibold text-stone-700">{d.currency}</p>
      <p className="text-sm font-semibold text-stone-900">{formatCurrency(d.amountChf)}</p>
      {d.currency !== 'CHF' && (
        <p className="text-xs text-stone-500">
          {formatCurrency(d.amount, d.currency)} original
        </p>
      )}
      <p className="text-xs text-stone-400">{d.count} transactions ({d.pct.toFixed(1)}%)</p>
    </div>
  );
}

export function CurrencyBreakdownSection({ dateFrom, dateTo }: Props) {
  const { data: raw, isLoading } = useCurrencyBreakdown(dateFrom, dateTo);

  const { chartData, totalChf } = useMemo(() => {
    if (!raw || raw.length === 0) return { chartData: [], totalChf: 0 };
    const totalChf = raw.reduce((s, r) => s + r.amountChf, 0);
    const chartData = raw.map((r) => ({
      ...r,
      pct: totalChf > 0 ? (r.amountChf / totalChf) * 100 : 0,
    }));
    return { chartData, totalChf };
  }, [raw]);

  if (isLoading) {
    return (
      <div className="flex items-center gap-6">
        <Skeleton className="size-44 rounded-full" />
        <div className="flex flex-1 flex-col gap-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
      </div>
    );
  }

  if (chartData.length === 0) {
    return <div className="flex h-48 items-center justify-center text-sm text-stone-400">No currency data.</div>;
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-stone-700">Currency Breakdown</h3>
        <span className="text-xs text-stone-400">{chartData.length} currencies</span>
      </div>

      <div className="flex items-center gap-6">
        <div className="relative size-44 shrink-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={chartData}
                dataKey="amountChf"
                nameKey="currency"
                cx="50%"
                cy="50%"
                innerRadius={45}
                outerRadius={70}
                paddingAngle={2}
                strokeWidth={0}
              >
                {chartData.map((entry) => (
                  <Cell key={entry.currency} fill={getCurrencyColor(entry.currency)} />
                ))}
              </Pie>
              <Tooltip content={<CustomTooltip />} />
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <p className="text-xs text-stone-400">Total</p>
            <p className="text-sm font-bold text-stone-800">{formatCurrency(totalChf)}</p>
          </div>
        </div>

        <div className="flex flex-1 flex-col gap-2.5">
          {chartData.map((d) => (
            <div key={d.currency} className="flex items-center gap-3">
              <span
                className="inline-block size-3 shrink-0 rounded-sm"
                style={{ backgroundColor: getCurrencyColor(d.currency) }}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-stone-800">{d.currency}</span>
                  <span className="text-sm font-semibold text-stone-900">{formatCurrency(d.amountChf)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-stone-400">{d.count} transactions</span>
                  <span className="text-xs font-medium text-stone-500">{d.pct.toFixed(1)}%</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
