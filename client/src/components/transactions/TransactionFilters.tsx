import { Search, X } from 'lucide-react';
import { SOURCES, SOURCE_LABELS, CURRENCIES } from '@/utils/constants';
import { CATEGORIES } from '@/utils/categoryColors';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectGroup,
  SelectItem,
} from '@/components/ui/select';
import type { TransactionFilters } from '@/types/transaction';

interface TransactionFiltersProps {
  filters: TransactionFilters;
  onUpdateFilters: (updates: Partial<TransactionFilters>) => void;
  onReset: () => void;
}

const TRANSACTION_TYPES = [
  { value: 'spending', label: 'Spending' },
  { value: 'income', label: 'Income' },
  { value: 'transfer', label: 'Transfer' },
  { value: 'investment', label: 'Investment' },
  { value: 'fee', label: 'Fee' },
];

export function TransactionFiltersBar({
  filters,
  onUpdateFilters,
  onReset,
}: TransactionFiltersProps) {
  const hasActiveFilters =
    filters.search ||
    filters.source ||
    filters.currency ||
    filters.category ||
    filters.transactionType ||
    filters.dateFrom ||
    filters.dateTo ||
    filters.amountMin !== undefined ||
    filters.amountMax !== undefined;

  return (
    <div className="flex flex-col gap-3">
      {/* Search + date row */}
      <div className="flex flex-wrap items-center gap-3">
        {/* Search */}
        <div className="relative flex-1 min-w-52">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-stone-400" />
          <Input
            type="text"
            placeholder="Search description or merchant..."
            value={filters.search ?? ''}
            onChange={(e) => onUpdateFilters({ search: e.target.value || undefined })}
            className="pl-9"
          />
        </div>

        {/* Date range */}
        <div className="flex items-center gap-2">
          <Input
            type="date"
            value={filters.dateFrom ?? ''}
            onChange={(e) => onUpdateFilters({ dateFrom: e.target.value || undefined })}
            className="w-auto"
          />
          <span className="text-xs text-stone-400">to</span>
          <Input
            type="date"
            value={filters.dateTo ?? ''}
            onChange={(e) => onUpdateFilters({ dateTo: e.target.value || undefined })}
            className="w-auto"
          />
        </div>

        {/* Reset */}
        {hasActiveFilters && (
          <Button variant="outline" size="sm" onClick={onReset}>
            <X className="size-3.5" />
            Clear filters
          </Button>
        )}
      </div>

      {/* Filter chips row */}
      <div className="flex flex-wrap items-center gap-3">
        {/* Source chips */}
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-stone-500 font-medium">Source:</span>
          <div className="flex gap-1">
            {SOURCES.map((source) => (
              <Button
                key={source}
                variant={filters.source === source ? 'default' : 'outline'}
                size="xs"
                onClick={() =>
                  onUpdateFilters({ source: filters.source === source ? undefined : source })
                }
                className="rounded-full"
              >
                {SOURCE_LABELS[source] ?? source}
              </Button>
            ))}
          </div>
        </div>

        {/* Currency tabs */}
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-stone-500 font-medium">Currency:</span>
          <div className="flex gap-1">
            {CURRENCIES.map((cur) => (
              <Button
                key={cur}
                variant={filters.currency === cur ? 'default' : 'outline'}
                size="xs"
                onClick={() =>
                  onUpdateFilters({ currency: filters.currency === cur ? undefined : cur })
                }
                className="rounded-full"
              >
                {cur}
              </Button>
            ))}
          </div>
        </div>

        {/* Category dropdown */}
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-stone-500 font-medium">Category:</span>
          <Select
            value={filters.category ?? 'all'}
            onValueChange={(val) =>
              onUpdateFilters({ category: val === 'all' ? undefined : val })
            }
          >
            <SelectTrigger size="sm" className="text-xs">
              <SelectValue placeholder="All categories" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="all">All categories</SelectItem>
                {CATEGORIES.map((cat) => (
                  <SelectItem key={cat} value={cat}>
                    {cat}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>

        {/* Type dropdown */}
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-stone-500 font-medium">Type:</span>
          <Select
            value={filters.transactionType ?? 'all'}
            onValueChange={(val) =>
              onUpdateFilters({ transactionType: val === 'all' ? undefined : val })
            }
          >
            <SelectTrigger size="sm" className="text-xs">
              <SelectValue placeholder="All types" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="all">All types</SelectItem>
                {TRANSACTION_TYPES.map((t) => (
                  <SelectItem key={t.value} value={t.value}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>

        {/* Amount range */}
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-stone-500 font-medium">Amount:</span>
          <Input
            type="number"
            placeholder="Min"
            value={filters.amountMin ?? ''}
            onChange={(e) =>
              onUpdateFilters({
                amountMin: e.target.value ? parseFloat(e.target.value) : undefined,
              })
            }
            className="w-20 text-xs"
          />
          <span className="text-xs text-stone-400">&ndash;</span>
          <Input
            type="number"
            placeholder="Max"
            value={filters.amountMax ?? ''}
            onChange={(e) =>
              onUpdateFilters({
                amountMax: e.target.value ? parseFloat(e.target.value) : undefined,
              })
            }
            className="w-20 text-xs"
          />
        </div>
      </div>
    </div>
  );
}
