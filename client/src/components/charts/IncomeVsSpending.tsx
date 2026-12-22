import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Area,
  CartesianGrid,
  Legend,
} from 'recharts';
import { formatCurrency, formatCompact } from '@/utils/formatCurrency.js';
import type { MonthlySummary } from '@/api/monthly.js';

interface IncomeVsSpendingProps {
  data: MonthlySummary[];
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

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
  return (
    <div className="rounded-lg border border-stone-200 bg-white px-4 py-3 shadow-md">
      <p className="mb-2 text-xs font-semibold text-stone-500">{label}</p>
      {payload.map((item) => (
        <div key={item.name} className="flex items-center gap-2">
          <span className="inline-block h-2 w-2 rounded-full" style={{ background: item.color }} />
          <span className="text-xs text-stone-600">{item.name}:</span>
          <span className="text-xs font-semibold text-stone-900">{formatCurrency(item.value)}</span>
        </div>
      ))}
    </div>
  );
}

export function IncomeVsSpending({ data }: IncomeVsSpendingProps) {
  const chartData = data.map((d) => ({
    label: `${MONTH_NAMES[(d.month - 1) % 12]} ${String(d.year).slice(2)}`,
    Income: d.totalIncome,
    Spending: d.totalSpending,
  }));

  if (chartData.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center text-sm text-stone-400">
        No trend data available.
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
        <defs>
          <linearGradient id="incomeGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#4a7c59" stopOpacity={0.15} />
            <stop offset="95%" stopColor="#4a7c59" stopOpacity={0} />
          </linearGradient>
          <linearGradient id="spendingGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#c4923a" stopOpacity={0.15} />
            <stop offset="95%" stopColor="#c4923a" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" vertical={false} />
        <XAxis
          dataKey="label"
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
        <Legend
          wrapperStyle={{ fontSize: '12px', color: '#78716c', paddingTop: '8px' }}
          iconType="circle"
          iconSize={8}
        />
        <Area
          type="monotone"
          dataKey="Income"
          stroke="none"
          fill="url(#incomeGradient)"
          fillOpacity={1}
        />
        <Area
          type="monotone"
          dataKey="Spending"
          stroke="none"
          fill="url(#spendingGradient)"
          fillOpacity={1}
        />
        <Line
          type="monotone"
          dataKey="Income"
          stroke="#4a7c59"
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 4, strokeWidth: 0 }}
        />
        <Line
          type="monotone"
          dataKey="Spending"
          stroke="#c4923a"
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 4, strokeWidth: 0 }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
