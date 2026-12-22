import { useCallback } from 'react';
import { useTransactions, useUpdateCategory, useToggleWorkRelated } from '@/hooks/useTransactions';
import { PageLayout } from '@/components/layout/PageLayout';
import { TransactionFiltersBar } from '@/components/transactions/TransactionFilters';
import { TransactionTable } from '@/components/transactions/TransactionTable';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { SortDirection } from '@/hooks/useSortable';
import type { TransactionFilters } from '@/types/transaction';

export default function Transactions() {
  const {
    transactions,
    total,
    page,
    pageSize,
    isLoading,
    isFetching,
    filters,
    updateFilters,
    resetFilters,
    setPage,
  } = useTransactions();

  const updateCategory = useUpdateCategory();
  const toggleWorkRelated = useToggleWorkRelated();

  const totalPages = Math.ceil(total / pageSize);

  function handleCategoryChange(id: number, category: string) {
    updateCategory.mutate({ id, category });
  }

  function handleToggleWorkRelated(id: number) {
    toggleWorkRelated.mutate(id);
  }

  const handleSort = useCallback(
    (key: string) => {
      const newDir: SortDirection =
        filters.sortBy === key && filters.sortDir !== 'asc' ? 'asc' : filters.sortBy === key ? 'desc' : 'asc';
      updateFilters({ sortBy: key as TransactionFilters["sortBy"], sortDir: newDir });
    },
    [filters.sortBy, filters.sortDir, updateFilters],
  );

  return (
    <PageLayout
      title="Transactions"
      description="All imported transactions across your accounts"
      actions={
        <div className="flex items-center gap-2 text-xs text-stone-500">
          {isFetching && !isLoading && (
            <span className="flex items-center gap-1.5 text-stone-400">
              <Skeleton className="size-3 rounded-full" />
              Refreshing...
            </span>
          )}
          <span className="font-medium text-stone-700">{total.toLocaleString('de-CH')}</span>
          <span>transactions</span>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        {/* Filters */}
        <Card>
          <CardContent className="p-4">
            <TransactionFiltersBar
              filters={filters}
              onUpdateFilters={updateFilters}
              onReset={resetFilters}
            />
          </CardContent>
        </Card>

        {/* Table */}
        <TransactionTable
          transactions={transactions}
          isLoading={isLoading}
          onCategoryChange={handleCategoryChange}
          onToggleWorkRelated={handleToggleWorkRelated}
          sortBy={filters.sortBy ?? null}
          sortDir={filters.sortDir ?? 'desc'}
          onSort={handleSort}
        />

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between">
            <p className="text-xs text-stone-500">
              Showing{' '}
              <span className="font-medium text-stone-700">
                {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)}
              </span>{' '}
              of{' '}
              <span className="font-medium text-stone-700">
                {total.toLocaleString('de-CH')}
              </span>
            </p>

            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="icon"
                onClick={() => setPage(page - 1)}
                disabled={page <= 1}
              >
                <ChevronLeft className="size-4" />
              </Button>

              {/* Page numbers */}
              {Array.from({ length: Math.min(totalPages, 7) }, (_, i) => {
                let pageNum: number;
                if (totalPages <= 7) {
                  pageNum = i + 1;
                } else if (page <= 4) {
                  pageNum = i + 1;
                } else if (page >= totalPages - 3) {
                  pageNum = totalPages - 6 + i;
                } else {
                  pageNum = page - 3 + i;
                }
                return (
                  <Button
                    key={pageNum}
                    variant={pageNum === page ? 'default' : 'outline'}
                    size="icon"
                    onClick={() => setPage(pageNum)}
                    className="text-xs"
                  >
                    {pageNum}
                  </Button>
                );
              })}

              <Button
                variant="outline"
                size="icon"
                onClick={() => setPage(page + 1)}
                disabled={page >= totalPages}
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </PageLayout>
  );
}
