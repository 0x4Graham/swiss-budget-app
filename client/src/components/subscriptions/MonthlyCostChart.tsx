import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { useMonthlyCostHistory } from '@/hooks/useSubscriptions';
import { formatCurrency } from '@/utils/formatCurrency';
import { Skeleton } from '@/components/ui/skeleton';

export function MonthlyCostChart() {
  const { data, isLoading } = useMonthlyCostHistory(12);

  if (isLoading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Skeleton className="size-5 rounded-full" />
      </div>
    );
  }

  if (!data || data.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-stone-400">
        No cost history available
      </div>
    );
  }

  const chartData = data.map((d) => ({
    ...d,
    label: d.month.slice(5), // "01", "02", etc.
  }));

  return (
    <div>
      <h3 className="mb-4 text-sm font-semibold text-stone-700">Monthly Subscription Cost</h3>
      <ResponsiveContainer width="100%" height={240}>
        <LineChart data={chartData}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
          <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#78716c' }} />
          <YAxis tick={{ fontSize: 12, fill: '#78716c' }} tickFormatter={(v: number) => `${v}`} />
          <Tooltip
            formatter={(value) => [formatCurrency(Number(value)), 'Cost']}
            labelFormatter={(label) => `Month: ${label}`}
            contentStyle={{
              borderRadius: '12px',
              border: '1px solid #e7e5e4',
              fontSize: '13px',
            }}
          />
          <Line
            type="monotone"
            dataKey="amount"
            stroke="#6b8f71"
            strokeWidth={2}
            dot={{ fill: '#6b8f71', r: 3 }}
            activeDot={{ r: 5 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
