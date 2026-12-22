import { useState, useMemo } from 'react';
import { ExternalLink } from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import { ArrowLeft, Briefcase } from 'lucide-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSpendingByCategory, useCategoryTransactions } from '@/hooks/useAnalytics.js';
import { toggleWorkRelated } from '@/api/transactions.js';
import { getCategoryColor } from '@/utils/categoryColors.js';
import { formatCurrency, formatCompact } from '@/utils/formatCurrency.js';
import { formatDate } from '@/utils/formatDate.js';
import { cn } from '@/utils/cn.js';
import { SOURCE_LABELS } from '@/utils/constants.js';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';

const DEFAULT_VISIBLE = 8;

interface Props {
  dateFrom: string;
  dateTo: string;
  onCategorySelect?: (category: string | null) => void;
  onDrillThrough?: (category: string) => void;
}

interface TooltipPayloadItem {
  value: number;
  payload: { category: string; amount: number; pct: number };
}

function CustomTooltip({ active, payload }: { active?: boolean; payload?: TooltipPayloadItem[] }) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]!;
  return (
    <div className="rounded-lg border border-stone-200 bg-white px-4 py-3 shadow-md">
      <p className="mb-1 text-xs font-semibold text-stone-700">{item.payload.category}</p>
      <p className="text-sm font-semibold text-stone-900">{formatCurrency(item.value)}</p>
      <p className="text-xs text-stone-400">{item.payload.pct.toFixed(1)}% of total</p>
      <p className="mt-1 text-[10px] text-stone-400">Click to see transactions</p>
    </div>
  );
}

export function SpendingByCategorySection({ dateFrom, dateTo, onCategorySelect, onDrillThrough }: Props) {
  const [showAll, setShowAll] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);

  function selectCategory(cat: string | null) {
    setSelectedCategory(cat);
    onCategorySelect?.(cat);
  }

  const { data: current, isLoading } = useSpendingByCategory(dateFrom, dateTo);
  const { data: transactions, isLoading: txLoading } = useCategoryTransactions(
    dateFrom,
    dateTo,
    selectedCategory,
  );

  const { chartData } = useMemo(() => {
    if (!current) return { chartData: [], total: 0 };
    const total = current.reduce((s, c) => s + c.amount, 0);
    const chartData = current.map((c) => ({
      category: c.category,
      amount: c.amount,
      pct: total > 0 ? (c.amount / total) * 100 : 0,
    }));
    return { chartData, total };
  }, [current]);

  const visible = showAll ? chartData : chartData.slice(0, DEFAULT_VISIBLE);

  if (isLoading) {
    return (
      <div className="flex flex-col gap-2">
        {[1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    );
  }

  if (chartData.length === 0) {
    return <div className="flex h-48 items-center justify-center text-sm text-stone-400">No spending data.</div>;
  }

  // Drill-down view: show transactions for a selected category
  if (selectedCategory) {
    const categoryTotal = chartData.find((c) => c.category === selectedCategory)?.amount ?? 0;
    const color = getCategoryColor(selectedCategory);

    return (
      <div>
        <div className="mb-4 flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => selectCategory(null)}
          >
            <ArrowLeft className="size-4" />
          </Button>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <span className="inline-block size-3 rounded-sm shrink-0" style={{ backgroundColor: color }} />
              <h3 className="text-sm font-semibold text-stone-700 truncate">{selectedCategory}</h3>
            </div>
            <p className="text-xs text-stone-400 mt-0.5">
              {formatCurrency(categoryTotal)} total &middot; {transactions?.length ?? 0} transactions
            </p>
          </div>
          {onDrillThrough && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onDrillThrough(selectedCategory!)}
              className="shrink-0 text-xs text-stone-500 gap-1"
            >
              View all <ExternalLink className="size-3" />
            </Button>
          )}
        </div>

        {txLoading ? (
          <div className="flex flex-col gap-2">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : transactions && transactions.length > 0 ? (
          <div className="max-h-[400px] overflow-y-auto -mx-1 px-1">
            <div className="divide-y divide-stone-50">
              {transactions.map((tx) => (
                <TransactionRow key={tx.id} tx={tx} dateFrom={dateFrom} dateTo={dateTo} />
              ))}
            </div>
          </div>
        ) : (
          <p className="py-8 text-center text-sm text-stone-400">No transactions found</p>
        )}
      </div>
    );
  }

  // Default view: bar chart
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-stone-700">Spending by Category</h3>
        <span className="text-xs text-stone-400">{chartData.length} categories</span>
      </div>

      <ResponsiveContainer width="100%" height={visible.length * 40 + 20}>
        <BarChart
          data={visible}
          layout="vertical"
          margin={{ top: 0, right: 80, left: 0, bottom: 0 }}
          onClick={(e) => {
            const row = e.activeIndex == null ? undefined : visible[Number(e.activeIndex)];
            if (row?.category) {
              selectCategory(row.category);
            }
          }}
          style={{ cursor: 'pointer' }}
        >
          <XAxis
            type="number"
            tick={{ fontSize: 11, fill: '#a8a29e' }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v: number) => formatCompact(v)}
          />
          <YAxis
            type="category"
            dataKey="category"
            tick={{ fontSize: 12, fill: '#57534e' }}
            axisLine={false}
            tickLine={false}
            width={110}
          />
          <Tooltip content={<CustomTooltip />} cursor={{ fill: '#f5f5f4' }} />
          <Bar dataKey="amount" radius={[0, 4, 4, 0]} barSize={20} label={<AmountLabel />}>
            {visible.map((entry) => (
              <Cell key={entry.category} fill={getCategoryColor(entry.category)} className="cursor-pointer" />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>

      {chartData.length > DEFAULT_VISIBLE && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setShowAll(!showAll)}
          className="mt-2 text-xs font-medium text-stone-500"
        >
          {showAll ? 'Show less' : `Show all ${chartData.length} categories`}
        </Button>
      )}
    </div>
  );
}

interface TransactionRowProps {
  tx: { id: number; date: string; merchant: string | null; description: string; amount: number; source: string; isWorkRelated: boolean };
  dateFrom: string;
  dateTo: string;
}

function TransactionRow({ tx, dateFrom, dateTo }: TransactionRowProps) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => toggleWorkRelated(tx.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['analytics', 'category-transactions', dateFrom, dateTo] });
      queryClient.invalidateQueries({ queryKey: ['analytics', 'spending-by-category', dateFrom, dateTo] });
      queryClient.invalidateQueries({ queryKey: ['analytics', 'monthly-summary', dateFrom, dateTo] });
      queryClient.invalidateQueries({ queryKey: ['analytics', 'daily-spending', dateFrom, dateTo] });
      queryClient.invalidateQueries({ queryKey: ['analytics', 'top-merchants', dateFrom, dateTo] });
    },
  });

  return (
    <div className={cn('flex items-center gap-3 py-2.5', tx.isWorkRelated && 'opacity-50')}>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="text-sm font-medium text-stone-800 truncate">
            {tx.merchant || tx.description}
          </p>
          {tx.isWorkRelated && (
            <Badge variant="secondary" className="shrink-0 bg-blue-50 text-[10px] font-medium text-blue-600">
              Work
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-2 mt-0.5">
          <span className="text-xs text-stone-400">{formatDate(tx.date)}</span>
          <span className="text-xs text-stone-300">&middot;</span>
          <span className="text-xs text-stone-400">
            {SOURCE_LABELS[tx.source] ?? tx.source}
          </span>
        </div>
      </div>
      <span className={cn('shrink-0 text-sm font-semibold', tx.isWorkRelated ? 'text-stone-400 line-through' : 'text-stone-900')}>
        {formatCurrency(tx.amount)}
      </span>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={() => mutation.mutate()}
        disabled={mutation.isPending}
        title={tx.isWorkRelated ? 'Unmark as work expense' : 'Mark as work expense'}
        className={cn(
          tx.isWorkRelated
            ? 'bg-blue-50 text-blue-600 hover:bg-blue-100'
            : 'text-stone-300 hover:text-stone-500',
        )}
      >
        <Briefcase className="size-3.5" />
      </Button>
    </div>
  );
}

interface AmountLabelProps {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  value?: number;
}

function AmountLabel(props: AmountLabelProps) {
  const { x = 0, y = 0, width = 0, height = 0 } = props;
  return (
    <text x={x + width + 6} y={y + height / 2} dy={4} fontSize={11} fill="#78716c">
      {formatCompact(props.value ?? 0)}
    </text>
  );
}
