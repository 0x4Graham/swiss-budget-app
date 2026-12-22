import { useBudgetStatus } from '@/hooks/useBudgets.js';
import { getCategoryColor } from '@/utils/categoryColors.js';
import { formatCurrency } from '@/utils/formatCurrency.js';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';

function CircularProgress({ percent, color, size = 64 }: { percent: number; color: string; size?: number }) {
  const strokeWidth = 5;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(percent, 100);
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <svg width={size} height={size} className="shrink-0 -rotate-90">
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="#f5f5f4"
        strokeWidth={strokeWidth}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke={percent > 100 ? '#ef4444' : color}
        strokeWidth={strokeWidth}
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        strokeLinecap="round"
      />
    </svg>
  );
}

interface BudgetTrackerProps {
  year?: number;
  month?: number;
}

export function BudgetTracker({ year: propYear, month: propMonth }: BudgetTrackerProps) {
  const now = new Date();
  const year = propYear ?? now.getFullYear();
  const month = propMonth ?? (now.getMonth() + 1);

  const { data: budgets, isLoading } = useBudgetStatus(year, month);

  if (isLoading) {
    return (
      <div className="flex flex-col gap-3">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-2 w-full" />
        <div className="grid grid-cols-2 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      </div>
    );
  }

  if (!budgets || budgets.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center text-sm text-stone-400">
        No budgets set. Add budgets in Settings.
      </div>
    );
  }

  const totalSpent = budgets.reduce((s, b) => s + b.spent, 0);
  const totalLimit = budgets.reduce((s, b) => s + b.limit, 0);
  const overallPercent = totalLimit > 0 ? (totalSpent / totalLimit) * 100 : 0;

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-stone-700">Budget Tracker</h3>
        <span className="text-xs text-stone-400">
          {new Date(year, month - 1).toLocaleString('en', { month: 'long', year: 'numeric' })}
        </span>
      </div>

      {/* Overall bar */}
      <div className="mb-5">
        <div className="mb-1 flex items-baseline justify-between">
          <span className="text-xs text-stone-500">Overall</span>
          <span className="text-xs font-medium text-stone-600">
            {formatCurrency(totalSpent)} / {formatCurrency(totalLimit)}
          </span>
        </div>
        <Progress
          value={Math.min(overallPercent, 100)}
          className="h-2"
          style={{
            ['--progress-color' as string]: overallPercent > 100 ? '#ef4444' : '#4a7c59',
          }}
        />
      </div>

      {/* Category grid */}
      <div className="grid grid-cols-2 gap-3">
        {budgets.map((b) => {
          const color = getCategoryColor(b.category);
          const isOver = b.remaining < 0;
          return (
            <Card key={b.id} size="sm" className="bg-stone-50">
              <CardContent className="flex items-center gap-3">
                <CircularProgress percent={b.percentUsed} color={color} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-stone-700">{b.category}</p>
                  <p className="text-xs text-stone-400">
                    {formatCurrency(b.spent)} / {formatCurrency(b.limit)}
                  </p>
                  <p className={`text-xs font-medium ${isOver ? 'text-red-500' : 'text-emerald-600'}`}>
                    {isOver ? `${formatCurrency(Math.abs(b.remaining))} over` : `${formatCurrency(b.remaining)} left`}
                  </p>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
