import { useRef } from 'react';
import { Briefcase } from 'lucide-react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { CategoryBadge } from './CategoryBadge';
import { SortableHeader } from '@/components/ui/SortableHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { formatCurrency } from '@/utils/formatCurrency';
import { formatDateSwiss } from '@/utils/formatDate';
import { SOURCE_LABELS, SOURCE_COLORS } from '@/utils/constants';
import { cn } from '@/utils/cn';
import type { Transaction } from '@/types/transaction';
import type { SortDirection } from '@/hooks/useSortable';

interface TransactionTableProps {
  transactions: Transaction[];
  isLoading: boolean;
  onCategoryChange?: (id: number, category: string) => void;
  onToggleWorkRelated?: (id: number) => void;
  sortBy?: string | null;
  sortDir?: SortDirection;
  onSort?: (key: string) => void;
}

function SourceBadge({ source }: { source: string }) {
  const color = SOURCE_COLORS[source] ?? '#6b7280';
  const label = SOURCE_LABELS[source] ?? source;
  return (
    <Badge
      variant="outline"
      className="border"
      style={{
        backgroundColor: `${color}18`,
        color,
        borderColor: `${color}30`,
      }}
    >
      {label}
    </Badge>
  );
}

function AmountCell({ amount, currency, amountChf }: { amount: number; currency: string; amountChf: number | null }) {
  const isPositive = amount > 0;
  const formatted = formatCurrency(Math.abs(amount), currency);
  return (
    <div className="text-right">
      <span
        className={cn(
          'font-medium tabular-nums',
          isPositive ? 'text-emerald-700' : 'text-stone-800',
        )}
      >
        {isPositive ? '+' : '-'}{formatted}
      </span>
      {amountChf !== null && currency !== 'CHF' && (
        <div className="text-xs text-stone-400 mt-0.5">
          {formatCurrency(Math.abs(amountChf), 'CHF')}
        </div>
      )}
    </div>
  );
}

/**
 * Tag a transaction as a reimbursable work expense. Tagged spend is excluded
 * from personal spending everywhere, so the control is deliberately present in
 * the main list rather than only in the analytics drill-down.
 */
function WorkExpenseToggle({
  isWorkRelated,
  onToggle,
}: {
  isWorkRelated: boolean;
  onToggle?: () => void;
}) {
  if (!onToggle) return null;
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      onClick={onToggle}
      aria-pressed={isWorkRelated}
      title={isWorkRelated ? 'Unmark as work expense' : 'Mark as work expense'}
      className={cn(
        isWorkRelated
          ? 'bg-blue-50 text-blue-600 hover:bg-blue-100'
          : 'text-stone-300 hover:text-stone-500',
      )}
    >
      <Briefcase className="size-3.5" />
    </Button>
  );
}

function MobileTransactionCard({
  tx,
  onCategoryChange,
  onToggleWorkRelated,
}: {
  tx: Transaction;
  onCategoryChange?: (id: number, category: string) => void;
  onToggleWorkRelated?: (id: number) => void;
}) {
  return (
    <div
      className={cn(
        'rounded-[1.35rem] border border-white/70 p-4 shadow-[0_12px_35px_rgba(63,46,31,0.08)] backdrop-blur-sm',
        tx.isWorkRelated ? 'bg-blue-50/60' : 'bg-white/80',
        tx.isDuplicate && 'opacity-40',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <SourceBadge source={tx.source} />
            <span className="text-xs font-medium uppercase tracking-[0.18em] text-stone-500">
              {formatDateSwiss(tx.date)}
            </span>
            {tx.isWorkRelated && (
              <Badge variant="secondary" className="bg-blue-50 text-[10px] font-medium text-blue-600">
                Work
              </Badge>
            )}
          </div>
          <p className="text-sm font-medium text-stone-900">
            {tx.merchant ?? tx.description}
          </p>
          {tx.merchant && tx.description !== tx.merchant && (
            <p className="mt-1 text-xs leading-5 text-stone-500">
              {tx.description}
            </p>
          )}
        </div>
        <AmountCell amount={tx.amount} currency={tx.currency} amountChf={tx.amountChf} />
      </div>

      <div className="mt-4 flex items-center justify-between gap-3 border-t border-stone-200/70 pt-3">
        <CategoryBadge
          category={tx.category}
          onCategoryChange={
            onCategoryChange
              ? (cat) => onCategoryChange(tx.id, cat)
              : undefined
          }
        />
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium uppercase tracking-[0.18em] text-stone-500">
            {tx.currency}
          </span>
          <WorkExpenseToggle
            isWorkRelated={tx.isWorkRelated ?? false}
            onToggle={onToggleWorkRelated ? () => onToggleWorkRelated(tx.id) : undefined}
          />
        </div>
      </div>
    </div>
  );
}

const ROW_HEIGHT = 56; // px

export function TransactionTable({
  transactions,
  isLoading,
  onCategoryChange,
  onToggleWorkRelated,
  sortBy = null,
  sortDir = 'desc',
  onSort,
}: TransactionTableProps) {
  const parentRef = useRef<HTMLDivElement>(null);

  const virtualizer = useVirtualizer({
    count: transactions.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 10,
  });

  const virtualItems = virtualizer.getVirtualItems();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20 text-stone-400">
        <div className="flex flex-col items-center gap-3">
          <Skeleton className="h-4 w-48" />
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-4 w-40" />
        </div>
      </div>
    );
  }

  if (transactions.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <p className="text-sm text-stone-500">No transactions found.</p>
        <p className="mt-1 text-xs text-stone-400">Try adjusting your filters or import a statement.</p>
      </div>
    );
  }

  return (
    <>
      <div className="space-y-3 md:hidden">
        {transactions.map((tx) => (
          <MobileTransactionCard
            key={tx.id}
            tx={tx}
            onCategoryChange={onCategoryChange}
            onToggleWorkRelated={onToggleWorkRelated}
          />
        ))}
      </div>

      <div className="hidden overflow-hidden rounded-[1.5rem] border border-white/70 bg-white/80 shadow-[0_18px_55px_rgba(63,46,31,0.08)] backdrop-blur-md md:block">
        <div className="grid grid-cols-[1fr_120px_2fr_160px_100px_110px_56px] items-center border-b border-stone-200/70 bg-stone-100/70 px-4 py-3">
          {onSort ? (
            <>
              <SortableHeader label="Date" sortKey="date" activeSortKey={sortBy ?? null} direction={sortDir} onToggle={onSort} />
              <SortableHeader label="Source" sortKey="source" activeSortKey={sortBy ?? null} direction={sortDir} onToggle={onSort} />
              <div className="text-xs font-semibold uppercase tracking-wide text-stone-500">Description</div>
              <SortableHeader label="Category" sortKey="category" activeSortKey={sortBy ?? null} direction={sortDir} onToggle={onSort} />
              <SortableHeader label="Amount" sortKey="amount" activeSortKey={sortBy ?? null} direction={sortDir} onToggle={onSort} align="right" />
              <SortableHeader label="Currency" sortKey="currency" activeSortKey={sortBy ?? null} direction={sortDir} onToggle={onSort} />
              <div className="text-xs font-semibold uppercase tracking-wide text-stone-500 text-center">Work</div>
            </>
          ) : (
            <>
              <div className="text-xs font-semibold uppercase tracking-wide text-stone-500">Date</div>
              <div className="text-xs font-semibold uppercase tracking-wide text-stone-500">Source</div>
              <div className="text-xs font-semibold uppercase tracking-wide text-stone-500">Description</div>
              <div className="text-xs font-semibold uppercase tracking-wide text-stone-500">Category</div>
              <div className="text-xs font-semibold uppercase tracking-wide text-stone-500 text-right">Amount</div>
              <div className="text-xs font-semibold uppercase tracking-wide text-stone-500">Currency</div>
              <div className="text-xs font-semibold uppercase tracking-wide text-stone-500 text-center">Work</div>
            </>
          )}
        </div>

        <div
          ref={parentRef}
          className="overflow-auto"
          style={{ height: Math.min(transactions.length * ROW_HEIGHT, 600) }}
        >
          <div
            style={{
              height: virtualizer.getTotalSize(),
              width: '100%',
              position: 'relative',
            }}
          >
            {virtualItems.map((virtualRow) => {
              const tx = transactions[virtualRow.index]!;
              return (
                <div
                  key={tx.id}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    height: ROW_HEIGHT,
                    transform: `translateY(${virtualRow.start}px)`,
                  }}
                  className={cn(
                    'grid grid-cols-[1fr_120px_2fr_160px_100px_110px_56px] items-center border-b border-stone-100/80 px-4 transition-colors hover:bg-stone-50/70',
                    tx.isWorkRelated && 'bg-blue-50/50',
                    tx.isDuplicate && 'opacity-40',
                  )}
                >
                  <div className="text-sm font-medium text-stone-600">
                    {formatDateSwiss(tx.date)}
                  </div>

                  <div>
                    <SourceBadge source={tx.source} />
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm text-stone-800">
                        {tx.merchant ?? tx.description}
                      </p>
                      {tx.isWorkRelated && (
                        <Badge variant="secondary" className="shrink-0 bg-blue-50 text-[10px] font-medium text-blue-600">
                          Work
                        </Badge>
                      )}
                    </div>
                    {tx.merchant && tx.description !== tx.merchant && (
                      <p className="truncate text-xs text-stone-400">{tx.description}</p>
                    )}
                  </div>

                  <div>
                    <CategoryBadge
                      category={tx.category}
                      onCategoryChange={
                        onCategoryChange
                          ? (cat) => onCategoryChange(tx.id, cat)
                          : undefined
                      }
                    />
                  </div>

                  <AmountCell
                    amount={tx.amount}
                    currency={tx.currency}
                    amountChf={tx.amountChf}
                  />

                  <div className="text-xs font-medium text-stone-500">{tx.currency}</div>

                  <div className="flex justify-center">
                    <WorkExpenseToggle
                      isWorkRelated={tx.isWorkRelated ?? false}
                      onToggle={onToggleWorkRelated ? () => onToggleWorkRelated(tx.id) : undefined}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </>
  );
}
