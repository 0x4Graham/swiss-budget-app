import { useMemo, useState, useRef, useCallback, useEffect } from 'react';
import { useDailySpending } from '@/hooks/useAnalytics.js';
import { formatCurrency } from '@/utils/formatCurrency.js';
import { cn } from '@/utils/cn.js';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Separator } from '@/components/ui/separator';
import { toLocalIsoDate } from '@/utils/formatDate';

const COLORS = ['#f5f5f0', '#d4e4c8', '#a8c99a', '#6b9a5c', '#3d6b2e'];
const HOVER_COLORS = ['#e7e5e4', '#b8d4a6', '#8ab87a', '#548844', '#2d5420'];
const DAY_LABELS = ['', 'Mon', '', 'Wed', '', 'Fri', ''];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

interface DayCell {
  date: string;
  amount: number;
  level: number;
  dayOfWeek: number;
  weekIndex: number;
}

interface TooltipState {
  cell: DayCell;
  x: number;
  y: number;
}

export function SpendingHeatmap() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const now = new Date();
  const oneYearAgo = new Date(now);
  oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
  oneYearAgo.setDate(oneYearAgo.getDate() + 1);

  const dateFrom = toLocalIsoDate(oneYearAgo);
  const dateTo = toLocalIsoDate(now);

  const { data: raw, isLoading } = useDailySpending(dateFrom, dateTo);

  // Measure container
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    function measure() {
      const w = el!.clientWidth || el!.getBoundingClientRect().width;
      if (w > 0) setContainerWidth(w);
    }

    // Read initial width, then re-measure after a frame for late-layout cases
    measure();
    requestAnimationFrame(measure);

    const ro = new ResizeObserver(() => measure());
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { cells, monthLabels, totalWeeks, weeklyTotals } = useMemo(() => {
    const amountMap = new Map((raw ?? []).map((d) => [d.date, d.amount]));

    const allDays: { date: string; amount: number; dayOfWeek: number }[] = [];
    const d = new Date(dateFrom);
    const end = new Date(dateTo);
    while (d <= end) {
      const ds = d.toISOString().slice(0, 10);
      allDays.push({
        date: ds,
        amount: amountMap.get(ds) ?? 0,
        dayOfWeek: d.getUTCDay(),
      });
      d.setUTCDate(d.getUTCDate() + 1);
    }

    const nonZero = allDays.filter((d) => d.amount > 0).map((d) => d.amount).sort((a, b) => a - b);
    const q1 = nonZero[Math.floor(nonZero.length * 0.25)] ?? 0;
    const q2 = nonZero[Math.floor(nonZero.length * 0.5)] ?? 0;
    const q3 = nonZero[Math.floor(nonZero.length * 0.75)] ?? 0;

    function getLevel(amount: number): number {
      if (amount === 0) return 0;
      if (amount <= q1) return 1;
      if (amount <= q2) return 2;
      if (amount <= q3) return 3;
      return 4;
    }

    let weekIndex = 0;
    const cells: DayCell[] = [];
    for (let i = 0; i < allDays.length; i++) {
      const day = allDays[i]!;
      if (i > 0 && day.dayOfWeek === 0) weekIndex++;
      cells.push({ ...day, level: getLevel(day.amount), weekIndex });
    }
    const totalWeeks = weekIndex + 1;

    // Weekly totals
    const weeklyTotals = new Map<number, number>();
    for (const cell of cells) {
      weeklyTotals.set(cell.weekIndex, (weeklyTotals.get(cell.weekIndex) ?? 0) + cell.amount);
    }

    const monthLabels: { label: string; weekIndex: number }[] = [];
    let lastMonth = -1;
    for (const cell of cells) {
      const m = new Date(cell.date).getMonth();
      if (m !== lastMonth && cell.dayOfWeek === 0) {
        monthLabels.push({ label: MONTH_SHORT[m]!, weekIndex: cell.weekIndex });
        lastMonth = m;
      }
    }

    return { cells, monthLabels, totalWeeks, weeklyTotals };
  }, [raw, dateFrom, dateTo]);

  // Dynamic sizing — fill the full container width
  const labelWidth = 30;
  const headerHeight = 20;
  const cellGap = 2;
  const cellSize = containerWidth > 0
    ? Math.max(8, Math.floor((containerWidth - labelWidth - 8) / totalWeeks) - cellGap)
    : 12;
  const step = cellSize + cellGap;
  const gridHeight = 7 * step;
  const svgWidth = containerWidth > 0 ? containerWidth : labelWidth + totalWeeks * step + 8;
  const svgHeight = headerHeight + gridHeight + 8;

  const handleMouseEnter = useCallback((cell: DayCell, e: React.MouseEvent<SVGRectElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const container = containerRef.current?.getBoundingClientRect();
    if (!container) return;
    setTooltip({
      cell,
      x: rect.left + rect.width / 2 - container.left,
      y: rect.top - container.top,
    });
  }, []);

  const handleMouseLeave = useCallback(() => setTooltip(null), []);

  const handleClick = useCallback((cell: DayCell) => {
    setSelectedDate((prev) => (prev === cell.date ? null : cell.date));
  }, []);

  // Selected day info
  const selectedCell = selectedDate ? cells.find((c) => c.date === selectedDate) : null;
  const selectedWeekCells = selectedCell
    ? cells.filter((c) => c.weekIndex === selectedCell.weekIndex)
    : [];
  const selectedWeekTotal = selectedCell
    ? weeklyTotals.get(selectedCell.weekIndex) ?? 0
    : 0;

  // Year totals for summary
  const yearTotal = useMemo(() => cells.reduce((s, c) => s + c.amount, 0), [cells]);
  const daysWithSpending = useMemo(() => cells.filter((c) => c.amount > 0).length, [cells]);
  const dailyAvg = daysWithSpending > 0 ? yearTotal / daysWithSpending : 0;
  const maxDay = useMemo(() => cells.reduce((max, c) => (c.amount > max.amount ? c : max), cells[0]!), [cells]);

  if (isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  function formatShortDate(dateStr: string): string {
    const d = new Date(dateStr + 'T00:00:00');
    return d.toLocaleDateString('de-CH', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  return (
    <div ref={containerRef} className="relative w-full min-w-0">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-stone-700">Spending Heatmap</h3>
        <span className="text-xs text-stone-400">Past 12 months</span>
      </div>

      {/* Summary stats */}
      <div className="mb-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Card size="sm">
          <CardContent>
            <p className="text-xs text-stone-400">Total Spent</p>
            <p className="text-base font-semibold text-stone-800">{formatCurrency(yearTotal)}</p>
          </CardContent>
        </Card>
        <Card size="sm">
          <CardContent>
            <p className="text-xs text-stone-400">Daily Average</p>
            <p className="text-base font-semibold text-stone-800">{formatCurrency(dailyAvg)}</p>
            <p className="text-[10px] text-stone-400">{daysWithSpending} days with spending</p>
          </CardContent>
        </Card>
        <Card size="sm">
          <CardContent>
            <p className="text-xs text-stone-400">Highest Day</p>
            <p className="text-base font-semibold text-stone-800">{formatCurrency(maxDay.amount)}</p>
            <p className="text-[10px] text-stone-400">{formatShortDate(maxDay.date)}</p>
          </CardContent>
        </Card>
        <Card size="sm">
          <CardContent>
            <p className="text-xs text-stone-400">Weekly Average</p>
            <p className="text-base font-semibold text-stone-800">
              {formatCurrency(yearTotal / totalWeeks)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Heatmap grid */}
      {containerWidth > 0 && totalWeeks > 0 && (
        <svg
          width={svgWidth}
          height={svgHeight}
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          style={{ display: 'block', maxWidth: '100%' }}
        >
          {/* Month labels */}
          {monthLabels.map((ml) => (
            <text
              key={`${ml.label}-${ml.weekIndex}`}
              x={labelWidth + ml.weekIndex * step}
              y={13}
              fontSize={10}
              fill="#a8a29e"
              className="select-none"
            >
              {ml.label}
            </text>
          ))}

          {/* Day labels */}
          {DAY_LABELS.map((label, i) =>
            label ? (
              <text
                key={i}
                x={0}
                y={headerHeight + i * step + cellSize - 1}
                fontSize={10}
                fill="#a8a29e"
                className="select-none"
              >
                {label}
              </text>
            ) : null,
          )}

          {/* Cells */}
          {cells.map((cell) => {
            const isSelected = cell.date === selectedDate;
            const isInSelectedWeek = selectedCell?.weekIndex === cell.weekIndex;
            return (
              <rect
                key={cell.date}
                x={labelWidth + cell.weekIndex * step}
                y={headerHeight + cell.dayOfWeek * step}
                width={cellSize}
                height={cellSize}
                rx={2}
                fill={isSelected ? HOVER_COLORS[cell.level] : COLORS[cell.level]}
                stroke={isSelected ? '#44403c' : isInSelectedWeek ? '#a8a29e' : 'none'}
                strokeWidth={isSelected ? 1.5 : isInSelectedWeek ? 0.5 : 0}
                className="cursor-pointer"
                style={{ transition: 'fill 120ms, stroke 120ms' }}
                onMouseEnter={(e) => handleMouseEnter(cell, e)}
                onMouseLeave={handleMouseLeave}
                onClick={() => handleClick(cell)}
              />
            );
          })}
        </svg>
      )}

      {/* Custom tooltip */}
      {tooltip && (
        <div
          className="pointer-events-none absolute z-50 rounded-lg border border-stone-200 bg-white px-3 py-2 shadow-lg"
          style={{
            left: tooltip.x,
            top: tooltip.y - 8,
            transform: 'translate(-50%, -100%)',
          }}
        >
          <p className="text-xs font-medium text-stone-800">
            {DAY_NAMES[tooltip.cell.dayOfWeek]}, {formatShortDate(tooltip.cell.date)}
          </p>
          <p className={cn(
            'text-sm font-semibold',
            tooltip.cell.amount > 0 ? 'text-stone-900' : 'text-stone-400',
          )}>
            {tooltip.cell.amount > 0 ? formatCurrency(tooltip.cell.amount) : 'No spending'}
          </p>
        </div>
      )}

      {/* Legend */}
      <div className="mt-3 flex items-center justify-between">
        <p className="text-[10px] text-stone-400">Click a day for week details</p>
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-stone-400">Less</span>
          {COLORS.map((color, i) => (
            <div
              key={i}
              className="size-3 rounded-sm"
              style={{ backgroundColor: color }}
            />
          ))}
          <span className="text-xs text-stone-400">More</span>
        </div>
      </div>

      {/* Selected day / week detail panel */}
      {selectedCell && (
        <Card className="mt-4 bg-stone-50 animate-in fade-in slide-in-from-top-1 duration-200">
          <CardContent>
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-stone-400">
                  {DAY_NAMES[selectedCell.dayOfWeek]}, {formatShortDate(selectedCell.date)}
                </p>
                <p className={cn(
                  'mt-1 text-2xl font-bold',
                  selectedCell.amount > 0 ? 'text-stone-900' : 'text-stone-400',
                )}>
                  {selectedCell.amount > 0 ? formatCurrency(selectedCell.amount) : 'No spending'}
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSelectedDate(null)}
              >
                Close
              </Button>
            </div>

            {/* Week breakdown */}
            <Separator className="my-3" />
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-medium text-stone-500">Week breakdown</p>
              <p className="text-xs font-semibold text-stone-700">
                Week total: {formatCurrency(selectedWeekTotal)}
              </p>
            </div>
            <div className="grid grid-cols-7 gap-1">
              {DAY_NAMES.map((name, dayIdx) => {
                const dayCell = selectedWeekCells.find((c) => c.dayOfWeek === dayIdx);
                const isToday = dayCell?.date === selectedDate;
                return (
                  <div
                    key={dayIdx}
                    className={cn(
                      'rounded-lg px-2 py-2 text-center transition-colors cursor-pointer',
                      isToday
                        ? 'bg-stone-800 text-white'
                        : dayCell && dayCell.amount > 0
                          ? 'bg-white border border-stone-200 hover:border-stone-300'
                          : 'bg-stone-100/50',
                    )}
                    onClick={() => dayCell && setSelectedDate(dayCell.date)}
                  >
                    <p className={cn(
                      'text-[10px] font-medium',
                      isToday ? 'text-stone-300' : 'text-stone-400',
                    )}>
                      {name.slice(0, 3)}
                    </p>
                    <p className={cn(
                      'mt-0.5 text-xs font-semibold',
                      isToday
                        ? 'text-white'
                        : dayCell && dayCell.amount > 0
                          ? 'text-stone-800'
                          : 'text-stone-300',
                    )}>
                      {dayCell ? (dayCell.amount > 0 ? formatCurrency(dayCell.amount) : '—') : ''}
                    </p>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
