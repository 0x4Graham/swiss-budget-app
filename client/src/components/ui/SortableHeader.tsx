import { ChevronUp, ChevronDown, ChevronsUpDown } from 'lucide-react';
import { cn } from '@/utils/cn';
import type { SortDirection } from '@/hooks/useSortable';

interface SortableHeaderProps {
  label: string;
  sortKey: string;
  activeSortKey: string | null;
  direction: SortDirection;
  onToggle: (key: string) => void;
  align?: 'left' | 'right';
  className?: string;
}

export function SortableHeader({
  label,
  sortKey,
  activeSortKey,
  direction,
  onToggle,
  align = 'left',
  className,
}: SortableHeaderProps) {
  const isActive = activeSortKey === sortKey;

  const Icon = isActive
    ? direction === 'asc'
      ? ChevronUp
      : ChevronDown
    : ChevronsUpDown;

  return (
    <button
      type="button"
      onClick={() => onToggle(sortKey)}
      className={cn(
        'group inline-flex items-center gap-1 cursor-pointer select-none text-xs font-semibold uppercase tracking-wide transition-colors',
        isActive ? 'text-stone-700' : 'text-stone-500 hover:text-stone-700',
        align === 'right' && 'justify-end w-full',
        className,
      )}
    >
      {label}
      <Icon
        className={cn(
          'h-3.5 w-3.5 shrink-0 transition-colors',
          isActive ? 'text-stone-600' : 'text-stone-300 group-hover:text-stone-400',
        )}
      />
    </button>
  );
}
