import { useState, useMemo } from 'react';
import {
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Line,
  ComposedChart,
} from 'recharts';
import { useNetWorthProjection } from '@/hooks/useNetWorth';
import { formatCurrency, formatCompact } from '@/utils/formatCurrency';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/utils/cn';

const PERIOD_OPTIONS = [
  { label: '5Y', value: 5 },
  { label: '10Y', value: 10 },
  { label: '20Y', value: 20 },
  { label: '30Y', value: 30 },
] as const;

const AREA_COLORS = {
  bankAccounts: { fill: '#d6d3d1', stroke: '#a8a29e' },      // stone
  investments: { fill: '#6ee7b7', stroke: '#10b981' },        // emerald
  crypto: { fill: '#fcd34d', stroke: '#f59e0b' },             // amber
  pillar3a: { fill: '#93c5fd', stroke: '#3b82f6' },           // blue
  propertyEquity: { fill: '#86efac', stroke: '#22c55e' },     // green
} as const;

interface TooltipPayloadEntry {
  name: string;
  value: number;
  color: string;
}

function CustomTooltip({ active, payload, label }: {
  active?: boolean;
  payload?: TooltipPayloadEntry[];
  label?: number;
}) {
  if (!active || !payload || !label) return null;

  // Find net worth from the payload
  const netWorthEntry = payload.find((p) => p.name === 'netWorth');
  const assetEntries = payload.filter((p) => p.name !== 'netWorth');

  return (
    <div className="rounded-xl border border-stone-200 bg-white px-4 py-3 shadow-lg">
      <p className="mb-2 text-sm font-semibold text-stone-700">{label}</p>
      {assetEntries.map((entry) => (
        <div key={entry.name} className="flex items-center justify-between gap-6 py-0.5">
          <div className="flex items-center gap-2">
            <div
              className="size-2.5 rounded-full"
              style={{ backgroundColor: entry.color }}
            />
            <span className="text-xs text-stone-500">{LABEL_MAP[entry.name] ?? entry.name}</span>
          </div>
          <span className="text-xs font-medium text-stone-700">
            {formatCurrency(entry.value)}
          </span>
        </div>
      ))}
      {netWorthEntry && (
        <div className="mt-1.5 border-t border-stone-100 pt-1.5 flex items-center justify-between gap-6">
          <span className="text-xs font-semibold text-stone-700">Net Worth</span>
          <span className="text-xs font-semibold text-emerald-700">
            {formatCurrency(netWorthEntry.value)}
          </span>
        </div>
      )}
    </div>
  );
}

const LABEL_MAP: Record<string, string> = {
  bankAccounts: 'Bank Accounts',
  investments: 'Investments',
  crypto: 'Crypto',
  pillar3a: 'Pillar 3a',
  propertyEquity: 'Property Equity',
  netWorth: 'Net Worth',
};

const MILESTONES = [500_000, 1_000_000, 1_500_000, 2_000_000, 3_000_000, 5_000_000];

export function NetWorthProjection() {
  const [years, setYears] = useState(30);
  const [investmentReturn, setInvestmentReturn] = useState(5);
  const [propertyGrowth, setPropertyGrowth] = useState(1.5);

  const { data: projection, isLoading } = useNetWorthProjection({
    years,
    investmentReturn,
    propertyGrowth,
  });

  // Compute milestones
  const milestones = useMemo(() => {
    if (!projection || projection.length === 0) return [];
    const startNetWorth = projection[0].netWorth;
    return MILESTONES
      .filter((m) => m > startNetWorth)
      .map((target) => {
        const point = projection.find((p) => p.netWorth >= target);
        if (!point) return null;
        return { target, year: point.year };
      })
      .filter((m): m is { target: number; year: number } => m !== null)
      .slice(0, 3); // Show max 3 milestones
  }, [projection]);

  if (isLoading) {
    return <Skeleton className="h-96 rounded-2xl" />;
  }

  if (!projection || projection.length === 0) {
    return (
      <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center">
        <p className="text-sm text-stone-400">
          Add accounts and assets to see your net worth projection.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Controls */}
      <div className="flex flex-wrap items-center gap-4">
        {/* Period pills */}
        <div className="flex rounded-lg border border-stone-200 bg-stone-50 p-0.5">
          {PERIOD_OPTIONS.map((opt) => (
            <Button
              key={opt.value}
              variant={years === opt.value ? 'secondary' : 'ghost'}
              size="xs"
              onClick={() => setYears(opt.value)}
              className={cn(
                years === opt.value && 'bg-white shadow-sm',
              )}
            >
              {opt.label}
            </Button>
          ))}
        </div>

        {/* Investment return */}
        <div className="flex items-center gap-2">
          <label className="text-xs text-stone-500">Return</label>
          <input
            type="range"
            min={0}
            max={12}
            step={0.5}
            value={investmentReturn}
            onChange={(e) => setInvestmentReturn(parseFloat(e.target.value))}
            className="h-1.5 w-20 cursor-pointer accent-emerald-600"
          />
          <span className="min-w-[2.5rem] text-xs font-medium text-stone-700">
            {investmentReturn.toFixed(1)}%
          </span>
        </div>

        {/* Property growth */}
        <div className="flex items-center gap-2">
          <label className="text-xs text-stone-500">Property</label>
          <input
            type="range"
            min={0}
            max={5}
            step={0.5}
            value={propertyGrowth}
            onChange={(e) => setPropertyGrowth(parseFloat(e.target.value))}
            className="h-1.5 w-20 cursor-pointer accent-emerald-600"
          />
          <span className="min-w-[2.5rem] text-xs font-medium text-stone-700">
            {propertyGrowth.toFixed(1)}%
          </span>
        </div>
      </div>

      {/* Chart */}
      <div className="h-80">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={projection} margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" vertical={false} />
            <XAxis
              dataKey="year"
              tick={{ fontSize: 11, fill: '#a8a29e' }}
              tickLine={false}
              axisLine={{ stroke: '#d6d3d1' }}
            />
            <YAxis
              tickFormatter={(v: number) => formatCompact(v)}
              tick={{ fontSize: 11, fill: '#a8a29e' }}
              tickLine={false}
              axisLine={false}
              width={55}
            />
            <Tooltip content={<CustomTooltip />} />
            <Area
              type="monotone"
              dataKey="bankAccounts"
              stackId="assets"
              fill={AREA_COLORS.bankAccounts.fill}
              stroke={AREA_COLORS.bankAccounts.stroke}
              strokeWidth={0}
              fillOpacity={0.85}
              name="bankAccounts"
            />
            <Area
              type="monotone"
              dataKey="crypto"
              stackId="assets"
              fill={AREA_COLORS.crypto.fill}
              stroke={AREA_COLORS.crypto.stroke}
              strokeWidth={0}
              fillOpacity={0.85}
              name="crypto"
            />
            <Area
              type="monotone"
              dataKey="pillar3a"
              stackId="assets"
              fill={AREA_COLORS.pillar3a.fill}
              stroke={AREA_COLORS.pillar3a.stroke}
              strokeWidth={0}
              fillOpacity={0.85}
              name="pillar3a"
            />
            <Area
              type="monotone"
              dataKey="investments"
              stackId="assets"
              fill={AREA_COLORS.investments.fill}
              stroke={AREA_COLORS.investments.stroke}
              strokeWidth={0}
              fillOpacity={0.85}
              name="investments"
            />
            <Area
              type="monotone"
              dataKey="propertyEquity"
              stackId="assets"
              fill={AREA_COLORS.propertyEquity.fill}
              stroke={AREA_COLORS.propertyEquity.stroke}
              strokeWidth={0}
              fillOpacity={0.85}
              name="propertyEquity"
            />
            <Line
              type="monotone"
              dataKey="netWorth"
              stroke="#1c1917"
              strokeWidth={2}
              dot={false}
              name="netWorth"
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-4 px-1">
        {Object.entries(AREA_COLORS).map(([key, colors]) => (
          <div key={key} className="flex items-center gap-1.5">
            <div
              className="size-2.5 rounded-full"
              style={{ backgroundColor: colors.stroke }}
            />
            <span className="text-xs text-stone-500">{LABEL_MAP[key]}</span>
          </div>
        ))}
        <div className="flex items-center gap-1.5">
          <div className="h-0.5 w-4 rounded bg-stone-900" />
          <span className="text-xs text-stone-500">Net Worth</span>
        </div>
      </div>

      {/* Milestones */}
      {milestones.length > 0 && (
        <div className="flex flex-wrap gap-3">
          {milestones.map((m) => (
            <div
              key={m.target}
              className="rounded-lg border border-emerald-100 bg-emerald-50 px-3 py-1.5"
            >
              <span className="text-xs font-medium text-emerald-800">
                {formatCompact(m.target)} net worth by {m.year}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
