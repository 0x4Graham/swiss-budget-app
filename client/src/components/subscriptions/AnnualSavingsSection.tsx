import { PiggyBank } from 'lucide-react';
import { useAnnualSavings } from '@/hooks/useSubscriptions';
import { formatCurrency } from '@/utils/formatCurrency';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table';

export function AnnualSavingsSection() {
  const { data, isLoading } = useAnnualSavings();

  if (isLoading) {
    return (
      <div className="flex h-48 items-center justify-center">
        <Skeleton className="size-5 rounded-full" />
      </div>
    );
  }

  if (!data || data.length === 0) {
    return (
      <div className="flex h-48 flex-col items-center justify-center gap-2 text-sm text-stone-400">
        <PiggyBank className="size-5" />
        No annual billing opportunities found
      </div>
    );
  }

  const totalSavings = data.reduce((sum, r) => sum + r.potentialSavings, 0);

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-stone-700">Annual Billing Savings</h3>
        <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
          Potential: {formatCurrency(totalSavings)}/yr
        </span>
      </div>

      <p className="mb-3 text-xs text-stone-400">
        Switch monthly subscriptions to annual billing (assumes ~2 months free)
      </p>

      <div className="overflow-hidden rounded-xl border border-stone-100">
        <Table>
          <TableHeader>
            <TableRow className="bg-stone-50 text-left text-xs font-medium uppercase tracking-wider text-stone-400">
              <TableHead className="px-4 py-2.5">Service</TableHead>
              <TableHead className="px-4 py-2.5 text-right">Monthly</TableHead>
              <TableHead className="px-4 py-2.5 text-right">Annual (monthly)</TableHead>
              <TableHead className="px-4 py-2.5 text-right">Est. Annual</TableHead>
              <TableHead className="px-4 py-2.5 text-right">Savings</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((row) => (
              <TableRow key={row.id} className="hover:bg-stone-50/50">
                <TableCell className="px-4 py-2.5 font-medium text-stone-700">{row.merchantName}</TableCell>
                <TableCell className="px-4 py-2.5 text-right tabular-nums text-stone-600">
                  {formatCurrency(row.monthlyAmount)}
                </TableCell>
                <TableCell className="px-4 py-2.5 text-right tabular-nums text-stone-400">
                  {formatCurrency(row.annualIfMonthly)}
                </TableCell>
                <TableCell className="px-4 py-2.5 text-right tabular-nums text-stone-600">
                  {formatCurrency(row.estimatedAnnualPrice)}
                </TableCell>
                <TableCell className="px-4 py-2.5 text-right tabular-nums font-semibold text-emerald-700">
                  {formatCurrency(row.potentialSavings)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow className="border-t border-stone-100 bg-stone-50">
              <TableCell className="px-4 py-2.5 font-semibold text-stone-700" colSpan={4}>
                Total potential savings
              </TableCell>
              <TableCell className="px-4 py-2.5 text-right tabular-nums font-bold text-emerald-700">
                {formatCurrency(totalSavings)}
              </TableCell>
            </TableRow>
          </TableFooter>
        </Table>
      </div>
    </div>
  );
}
