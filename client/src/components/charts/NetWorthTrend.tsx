import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import { formatCurrency } from '@/utils/formatCurrency';
import { formatMonthYear } from '@/utils/formatDate';
import type { NetWorthSnapshot } from '@/api/networth';

interface NetWorthTrendProps {
  snapshots: NetWorthSnapshot[];
}

interface TooltipPayload {
  value: number;
}

function CustomTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: TooltipPayload[];
  label?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl border border-stone-200 bg-white px-4 py-3 shadow-sm">
      <p className="text-xs text-stone-500">{label}</p>
      <p className="mt-1 text-base font-semibold text-stone-900">
        {formatCurrency(payload[0].value)}
      </p>
    </div>
  );
}

export function NetWorthTrend({ snapshots }: NetWorthTrendProps) {
  // Take up to 12 most recent, reverse so oldest is on the left
  const data = [...snapshots]
    .slice(0, 12)
    .reverse()
    .map((s) => ({
      date: formatMonthYear(s.date),
      netWorth: s.netWorth ?? 0,
    }));

  if (data.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center text-sm text-stone-400">
        No snapshot history yet. Take a snapshot to start tracking.
      </div>
    );
  }

  const minVal = Math.min(...data.map((d) => d.netWorth));
  const maxVal = Math.max(...data.map((d) => d.netWorth));
  const padding = (maxVal - minVal) * 0.1 || 10000;

  return (
    <ResponsiveContainer width="100%" height={220}>
      <AreaChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="netWorthGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#78716c" stopOpacity={0.15} />
            <stop offset="95%" stopColor="#78716c" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" vertical={false} />
        <XAxis
          dataKey="date"
          tick={{ fontSize: 11, fill: '#a8a29e' }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          domain={[minVal - padding, maxVal + padding]}
          tick={{ fontSize: 11, fill: '#a8a29e' }}
          axisLine={false}
          tickLine={false}
          tickFormatter={(v) =>
            new Intl.NumberFormat('de-CH', { notation: 'compact', maximumFractionDigits: 0 }).format(v)
          }
          width={60}
        />
        <Tooltip content={<CustomTooltip />} />
        <Area
          type="monotone"
          dataKey="netWorth"
          stroke="#78716c"
          strokeWidth={2}
          fill="url(#netWorthGrad)"
          dot={false}
          activeDot={{ r: 4, fill: '#78716c' }}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
