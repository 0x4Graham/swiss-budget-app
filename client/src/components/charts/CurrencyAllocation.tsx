import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { formatCurrency } from '@/utils/formatCurrency';

interface CurrencyAllocationProps {
  allocation: Record<string, number>;
}

const CURRENCY_COLORS: Record<string, string> = {
  CHF: '#6b8f71',
  USD: '#4a7c59',
  EUR: '#8fa882',
  GBP: '#a8b5a0',
  JPY: '#c8c4b0',
};

const FALLBACK_COLORS = ['#6b8f71', '#4a7c59', '#8fa882', '#a8b5a0', '#c8c4b0', '#d5d0be'];

export function CurrencyAllocation({ allocation }: CurrencyAllocationProps) {
  const entries = Object.entries(allocation).filter(([, v]) => v > 0);

  if (entries.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center text-sm text-stone-400">
        No data
      </div>
    );
  }

  const total = entries.reduce((s, [, v]) => s + v, 0);
  const data = entries.map(([name, value]) => ({
    name,
    value,
    percent: total > 0 ? (value / total) * 100 : 0,
  }));

  return (
    <div className="h-52">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            cx="50%"
            cy="50%"
            innerRadius={48}
            outerRadius={72}
            paddingAngle={2}
            dataKey="value"
            strokeWidth={0}
          >
            {data.map((entry, idx) => (
              <Cell
                key={entry.name}
                fill={CURRENCY_COLORS[entry.name] ?? FALLBACK_COLORS[idx % FALLBACK_COLORS.length]}
              />
            ))}
          </Pie>
          <Tooltip
            formatter={(value, name) => [
              formatCurrency(Number(value), 'CHF'),
              name,
            ]}
            contentStyle={{
              borderRadius: 8,
              border: '1px solid #e7e5e4',
              fontSize: 12,
              color: '#44403c',
            }}
          />
          <Legend
            iconType="circle"
            iconSize={8}
            formatter={(value) => {
              const item = data.find((d) => d.name === value);
              return (
                <span className="text-xs text-stone-600">
                  {value}{' '}
                  <span className="text-stone-400">
                    {item ? `${item.percent.toFixed(1)}%` : ''}
                  </span>
                </span>
              );
            }}
          />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}
