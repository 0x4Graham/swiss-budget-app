import { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Badge } from '@/components/ui/badge';
import { CATEGORIES, getCategoryColor } from '@/utils/categoryColors';
import { cn } from '@/utils/cn';

interface CategoryBadgeProps {
  category: string | null;
  onCategoryChange?: (category: string) => void;
  readonly?: boolean;
}

export function CategoryBadge({
  category,
  onCategoryChange,
  readonly = false,
}: CategoryBadgeProps) {
  const [open, setOpen] = useState(false);
  const badgeRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const displayCategory = category ?? 'Other';
  const color = getCategoryColor(displayCategory);

  // Position state for the portal dropdown
  const [pos, setPos] = useState({ top: 0, left: 0, openUp: false });

  const updatePosition = useCallback(() => {
    if (!badgeRef.current) return;
    const rect = badgeRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const dropdownHeight = 320; // approximate max height
    const openUp = spaceBelow < dropdownHeight && rect.top > dropdownHeight;

    setPos({
      top: openUp ? rect.top : rect.bottom + 4,
      left: rect.left,
      openUp,
    });
  }, []);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    function handleClick(e: MouseEvent) {
      const target = e.target as Node;
      if (
        badgeRef.current && !badgeRef.current.contains(target) &&
        dropdownRef.current && !dropdownRef.current.contains(target)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [open]);

  // Update position when opening and on scroll
  useEffect(() => {
    if (!open) return;
    updatePosition();
    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('resize', updatePosition);
    return () => {
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
    };
  }, [open, updatePosition]);

  if (readonly || !onCategoryChange) {
    return (
      <Badge
        variant="outline"
        className="border"
        style={{
          backgroundColor: `${color}20`,
          color,
          borderColor: `${color}40`,
        }}
      >
        {displayCategory}
      </Badge>
    );
  }

  return (
    <div ref={badgeRef} className="relative inline-block">
      <Badge
        variant="outline"
        className="cursor-pointer border"
        style={{
          backgroundColor: `${color}20`,
          color,
          borderColor: `${color}40`,
        }}
        onClick={() => setOpen((prev) => !prev)}
      >
        {displayCategory}
        <svg
          className="ml-1 size-3 opacity-60"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </Badge>

      {open &&
        createPortal(
          <div
            ref={dropdownRef}
            className="fixed z-[9999] w-44 rounded-lg border border-stone-200 bg-white py-1 shadow-lg"
            style={{
              top: pos.openUp ? undefined : pos.top,
              bottom: pos.openUp ? window.innerHeight - pos.top + 4 : undefined,
              left: pos.left,
              maxHeight: 320,
              overflowY: 'auto',
            }}
          >
            {CATEGORIES.map((cat) => {
              const catColor = getCategoryColor(cat);
              const isSelected = cat === displayCategory;
              return (
                <button
                  key={cat}
                  className={cn(
                    'flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-stone-50 transition-colors',
                    isSelected && 'bg-stone-50 font-medium',
                  )}
                  onClick={() => {
                    onCategoryChange(cat);
                    setOpen(false);
                  }}
                >
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: catColor }}
                  />
                  {cat}
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </div>
  );
}
