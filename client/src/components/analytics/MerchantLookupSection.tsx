import { useDeferredValue, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, ArrowUpRight } from 'lucide-react';
import { useMerchantSearch } from '@/hooks/useAnalytics';
import { formatCurrency } from '@/utils/formatCurrency';
import { formatDate } from '@/utils/formatDate';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';

interface MerchantLookupSectionProps {
  dateFrom: string;
  dateTo: string;
}

export function MerchantLookupSection({
  dateFrom,
  dateTo,
}: MerchantLookupSectionProps) {
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query.trim());
  const navigate = useNavigate();
  const shouldSearch = deferredQuery.length >= 2;
  const { data = [], isLoading } = useMerchantSearch(
    dateFrom,
    dateTo,
    shouldSearch ? deferredQuery : null,
  );

  const totals = useMemo(() => {
    return data.reduce(
      (acc, row) => ({
        amount: acc.amount + row.amount,
        count: acc.count + row.count,
      }),
      { amount: 0, count: 0 },
    );
  }, [data]);

  function openTransactions() {
    const params = new URLSearchParams();
    params.set('dateFrom', dateFrom);
    params.set('dateTo', dateTo);
    params.set('search', query.trim());
    navigate(`/transactions?${params.toString()}`);
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-stone-800">
            Merchant Lookup
          </h3>
          <p className="mt-1 text-sm leading-6 text-stone-500">
            Search a merchant name to see how much you have paid in the selected period.
          </p>
        </div>
        <div className="flex w-full max-w-xl items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-stone-400" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder='Try "ParkingPay"'
              className="h-10 rounded-full border-white/80 bg-white/80 pl-10 pr-4 shadow-sm"
            />
          </div>
          <Button
            variant="outline"
            onClick={openTransactions}
            disabled={query.trim().length === 0}
            className="rounded-full border-white/80 bg-white/80"
          >
            <ArrowUpRight data-icon="inline-end" />
            Open Matches
          </Button>
        </div>
      </div>

      {!shouldSearch ? (
        <div className="rounded-[1.2rem] border border-dashed border-stone-300/80 bg-stone-50/70 px-4 py-8 text-center text-sm text-stone-500">
          Enter at least 2 characters to search merchants.
        </div>
      ) : isLoading ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-24 w-full rounded-[1.25rem]" />
          <Skeleton className="h-16 w-full rounded-[1.25rem]" />
          <Skeleton className="h-16 w-full rounded-[1.25rem]" />
        </div>
      ) : data.length === 0 ? (
        <div className="rounded-[1.2rem] border border-dashed border-stone-300/80 bg-stone-50/70 px-4 py-8 text-center text-sm text-stone-500">
          No matching merchants found for <span className="font-medium text-stone-800">{deferredQuery}</span>.
        </div>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-[1.25rem] border border-white/70 bg-white/80 px-4 py-4 shadow-sm">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-stone-500">
                Total paid
              </p>
              <p className="mt-2 text-2xl font-semibold text-stone-950">
                {formatCurrency(totals.amount)}
              </p>
            </div>
            <div className="rounded-[1.25rem] border border-white/70 bg-white/80 px-4 py-4 shadow-sm">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-stone-500">
                Transactions
              </p>
              <p className="mt-2 text-2xl font-semibold text-stone-950">
                {totals.count}
              </p>
            </div>
            <div className="rounded-[1.25rem] border border-white/70 bg-white/80 px-4 py-4 shadow-sm">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-stone-500">
                Matching merchants
              </p>
              <p className="mt-2 text-2xl font-semibold text-stone-950">
                {data.length}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            {data.map((row) => (
              <div
                key={row.merchant}
                className="flex flex-col gap-3 rounded-[1.2rem] border border-white/70 bg-white/80 px-4 py-4 shadow-sm md:flex-row md:items-center md:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-medium text-stone-900">
                      {row.merchant}
                    </p>
                    <Badge variant="secondary">
                      {row.count} tx
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-stone-500">
                    Last payment {formatDate(row.lastDate)}
                  </p>
                </div>
                <p className="text-lg font-semibold text-stone-950">
                  {formatCurrency(row.amount)}
                </p>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
