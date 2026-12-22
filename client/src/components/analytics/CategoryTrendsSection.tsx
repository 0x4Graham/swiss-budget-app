import { useState, useMemo } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import { useCategoryTrends } from '@/hooks/useAnalytics.js';
import { getDateRange, type Period } from '@/utils/periodRanges.js';
import { getCategoryColor } from '@/utils/categoryColors.js';
import { formatCurrency, formatCompact } from '@/utils/formatCurrency.js';
import { Skeleton } from '@/components/ui/skeleton';
import { PeriodToggle } from './PeriodToggle.js';

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const TOP_N = 8;

interface TooltipPayloadItem {
  value: number;
  name: string;
  color: string;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: TooltipPayloadItem[];
  label?: string;
}

function CustomTooltip({ active, payload, label }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const sorted = [...payload].sort((a, b) => b.value - a.value);
  return (
    <div className="rounded-lg border border-stone-200 bg-white px-4 py-3 shadow-md">
      <p className="mb-2 text-xs font-semibold text-stone-500">{label}</p>
      {sorted.map((item) =>
        item.value > 0 ? (
          <div key={item.name} className="flex items-center gap-2">
            <span className="inline-block size-2 rounded-full" style={{ background: item.color }} />
            <span className="text-xs text-stone-600">{item.name}:</span>
            <span className="text-xs font-semibold text-stone-900">{formatCurrency(item.value)}</span>
          </div>
        ) : null,
      )}
    </div>
  );
}

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split('-');
  const mi = parseInt(m!, 10) - 1;
  return `${MONTH_SHORT[mi]} ${y!.slice(2)}`;
}

export function CategoryTrendsSection() {
  const [period, setPeriod] = useState<Period>('1y');
  const { dateFrom, dateTo } = getDateRange(period);
  const { data: raw, isLoading } = useCategoryTrends(dateFrom, dateTo);

  const { chartData, categories } = useMemo(() => {
    if (!raw || raw.length === 0) return { chartData: [], categories: [] as string[] };

    // Sum per category to find top N
    const totals = new Map<string, number>();
    for (const r of raw) {
      totals.set(r.category, (totals.get(r.category) ?? 0) + r.amount);
    }
    const sorted = [...totals.entries()].sort((a, b) => b[1] - a[1]);
    const topCategories = sorted.slice(0, TOP_N).map(([c]) => c);
    const hasOther = sorted.length > TOP_N;

    // Pivot into recharts format
    const monthMap = new Map<string, Record<string, number>>();
    for (const r of raw) {
      if (!monthMap.has(r.month)) monthMap.set(r.month, {});
      const row = monthMap.get(r.month)!;
      if (topCategories.includes(r.category)) {
        row[r.category] = (row[r.category] ?? 0) + r.amount;
      } else if (hasOther) {
        row['Other'] = (row['Other'] ?? 0) + r.amount;
      }
    }

    const months = [...monthMap.keys()].sort();
    const chartData = months.map((m) => ({
      month: formatMonthLabel(m),
      ...monthMap.get(m),
    }));

    const categories = hasOther ? [...topCategories, 'Other'] : topCategories;
    return { chartData, categories };
  }, [raw]);

  if (isLoading) {
    return (
      <div className="flex flex-col gap-3">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-[300px] w-full" />
      </div>
    );
  }

  if (chartData.length === 0) {
    return <div className="flex h-48 items-center justify-center text-sm text-stone-400">No trend data.</div>;
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-stone-700">Category Trends</h3>
        <PeriodToggle period={period} onChange={setPeriod} />
      </div>

      <ResponsiveContainer width="100%" height={300}>
        <LineChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" vertical={false} />
          <XAxis
            dataKey="month"
            tick={{ fontSize: 11, fill: '#a8a29e' }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tick={{ fontSize: 11, fill: '#a8a29e' }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v: number) => formatCompact(v)}
            width={52}
          />
          <Tooltip content={<CustomTooltip />} />
          {categories.map((cat) => (
            <Line
              key={cat}
              type="monotone"
              dataKey={cat}
              stroke={getCategoryColor(cat)}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 3, strokeWidth: 0 }}
              connectNulls
            />
          ))}
        </LineChart>
      </ResponsiveContainer>

      {/* Legend */}
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
        {categories.map((cat) => (
          <div key={cat} className="flex items-center gap-1.5">
            <span
              className="inline-block size-2 rounded-full"
              style={{ backgroundColor: getCategoryColor(cat) }}
            />
            <span className="text-xs text-stone-500">{cat}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
