import { TriangleAlert } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useUpcoming } from '@/hooks/useBudgets';
import { getCategoryColor } from '@/utils/categoryColors';
import { formatDateSwiss } from '@/utils/formatDate';
import { formatNumber } from '@/utils/formatCurrency';
import { cn } from '@/utils/cn';
import type { UpcomingItem } from '@/api/budgets';

const chf = (n: number) => `CHF ${formatNumber(Math.round(n), 0)}`;
const CADENCE: Record<UpcomingItem['cadence'], string> = { monthly: 'monthly', quarterly: 'quarterly', yearly: 'yearly' };

function when(item: UpcomingItem): string {
  if (item.dueInDays < 0) return `expected ${-item.dueInDays} day${item.dueInDays === -1 ? '' : 's'} ago`;
  if (item.dueInDays === 0) return 'today';
  if (item.dueInDays === 1) return 'tomorrow';
  return `in ${item.dueInDays} days`;
}

/**
 * Recurring bills and income the ledger expects in the next 30 days, and whether each
 * paying account holds enough to cover its share of them.
 */
export function UpcomingBills() {
  const { data, isLoading } = useUpcoming(30);

  if (isLoading) return <Skeleton className="h-40 rounded-[1.5rem]" />;
  if (!data || (data.bills.length === 0 && data.income.length === 0)) return null;

  const short = data.accounts.filter((a) => a.balanceChf != null && a.due > a.balanceChf);
  const rows = [...data.bills, ...data.income].sort((a, b) => a.nextDate.localeCompare(b.nextDate));

  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-600">Coming up · next 30 days</span>
          <span className="text-sm font-normal text-stone-600">
            <span className="font-medium text-stone-900">{chf(data.totals.billsDue)}</span> in bills
            {data.totals.billsPersonal < data.totals.billsDue - 1 && <> ({chf(data.totals.billsPersonal)} your share)</>}
            {data.totals.incomeExpected > 0 && (
              <>
                {' · '}
                <span className="font-medium text-[var(--color-positive)]">{chf(data.totals.incomeExpected)}</span> expected in
              </>
            )}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {short.map((a) => (
          <p key={a.name} className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-sm leading-6 text-amber-950" role="alert">
            <TriangleAlert className="mt-1 size-4 shrink-0 text-amber-700" aria-hidden />
            <span>
              <span className="font-medium">{a.name}</span> holds {chf(a.balanceChf!)}
              {a.balanceAsOf && <> (as of {formatDateSwiss(a.balanceAsOf)})</>} but {chf(a.due)} is due from it — short by{' '}
              <span className="font-medium">{chf(a.due - a.balanceChf!)}</span>.
            </span>
          </p>
        ))}

        <ul className="flex flex-col divide-y divide-stone-200/70">
          {rows.map((item) => {
            const incoming = item.direction === 'in';
            const shared = !incoming && item.personalAmount < item.amount - 1;
            return (
              <li key={item.key} className="grid grid-cols-[5.5rem_1fr_auto] items-baseline gap-x-4 py-2.5 text-sm">
                <span className={cn('tabular-nums text-stone-600', item.dueInDays < 0 && 'text-amber-700')}>
                  {formatDateSwiss(item.nextDate).slice(0, 6)}
                </span>
                <span className="min-w-0">
                  <span className="mr-2 inline-block size-2 rounded-full align-middle" style={{ background: getCategoryColor(item.category ?? 'Other') }} />
                  <span className="font-medium text-stone-900">{item.name}</span>
                  <span className="text-xs text-stone-500">
                    {' '}
                    · {CADENCE[item.cadence]} · {when(item)}
                  </span>
                </span>
                <span className="text-right tabular-nums">
                  <span className={cn('font-medium', incoming ? 'text-[var(--color-positive)]' : 'text-stone-900')}>
                    {incoming ? '+' : ''}
                    {chf(item.amount)}
                  </span>
                  {shared && <span className="block text-xs text-stone-500">{chf(item.personalAmount)} yours</span>}
                </span>
              </li>
            );
          })}
        </ul>

        <p className="text-xs leading-5 text-stone-500">
          Read from your own history: a payee paid about the same amount at a steady monthly, quarterly or yearly rhythm is
          expected again one period after its last payment. Dates are estimates; account balances are as last imported.
        </p>
      </CardContent>
    </Card>
  );
}
