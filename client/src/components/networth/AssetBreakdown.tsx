import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { formatCurrency } from '@/utils/formatCurrency';
import type { NetWorthSummary } from '@/api/networth';

interface AssetBreakdownProps {
  summary: NetWorthSummary;
}

const ASSET_COLORS: Record<string, string> = {
  'Bank Accounts': '#78716c',
  Investments: '#57534e',
  Crypto: '#a8a29e',
  'Pillar 3a': '#d6d3d1',
  'Property Equity': '#44403c',
};

interface TooltipPayload {
  name: string;
  value: number;
}

function CustomTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: { payload: TooltipPayload }[];
}) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0].payload;
  return (
    <div className="rounded-xl border border-stone-200 bg-white px-4 py-3 shadow-sm">
      <p className="text-xs text-stone-500">{item.name}</p>
      <p className="mt-1 text-sm font-semibold text-stone-900">{formatCurrency(item.value)}</p>
    </div>
  );
}

export function AssetBreakdown({ summary }: AssetBreakdownProps) {
  const segments = [
    { name: 'Bank Accounts', value: summary.bankAccountsChf },
    { name: 'Investments', value: summary.investmentsChf },
    { name: 'Crypto', value: summary.cryptoChf },
    { name: 'Pillar 3a', value: summary.pillar3aChf },
    { name: 'Property Equity', value: summary.propertyEquity },
  ].filter((s) => s.value > 0);

  if (segments.length === 0) {
    return (
      <div className="flex h-40 items-center justify-center text-sm text-stone-400">
        No asset data available.
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={240}>
      <PieChart>
        <Pie
          data={segments}
          cx="50%"
          cy="50%"
          innerRadius={60}
          outerRadius={90}
          paddingAngle={2}
          dataKey="value"
        >
          {segments.map((entry) => (
            <Cell
              key={entry.name}
              fill={ASSET_COLORS[entry.name] ?? '#78716c'}
            />
          ))}
        </Pie>
        <Tooltip content={<CustomTooltip />} />
        <Legend
          formatter={(value) => (
            <span className="text-xs text-stone-600">{value}</span>
          )}
        />
      </PieChart>
    </ResponsiveContainer>
  );
}
