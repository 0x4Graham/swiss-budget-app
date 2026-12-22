import { ResponsiveContainer, LineChart, Line, Tooltip } from 'recharts';
import { useCandles } from '@/hooks/useLivePrices';

interface PriceSparklineProps {
  ticker: string | null | undefined;
  days?: number;
}

export function PriceSparkline({ ticker, days = 7 }: PriceSparklineProps) {
  const { data: candles, isLoading } = useCandles(ticker, days);

  if (!ticker) {
    return <div className="h-8 w-20" />;
  }

  if (isLoading) {
    return (
      <div className="h-8 w-20 animate-pulse rounded bg-stone-100" />
    );
  }

  if (!candles || candles.length < 2) {
    return <div className="h-8 w-20 text-center text-[10px] text-stone-300">No data</div>;
  }

  const firstClose = candles[0]?.close ?? 0;
  const lastClose = candles[candles.length - 1]?.close ?? 0;
  const isUp = lastClose >= firstClose;
  const lineColor = isUp ? '#10b981' : '#ef4444';

  return (
    <div className="h-8 w-20">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={candles} margin={{ top: 2, right: 2, bottom: 2, left: 2 }}>
          <Line
            type="monotone"
            dataKey="close"
            stroke={lineColor}
            strokeWidth={1.5}
            dot={false}
            isAnimationActive={false}
          />
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.[0]) return null;
              const item = payload[0].payload as { date: string; close: number };
              return (
                <div className="rounded bg-stone-800 px-1.5 py-0.5 text-[10px] text-white shadow">
                  {item.date}: {item.close.toFixed(2)}
                </div>
              );
            }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
