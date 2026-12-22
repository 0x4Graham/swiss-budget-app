import { useState, useMemo } from 'react';
import { Layers } from 'lucide-react';
import { useSubscriptions } from '@/hooks/useSubscriptions';
import { formatCurrency } from '@/utils/formatCurrency';
import type { Subscription } from '@/api/subscriptions';

function getMonthly(sub: Subscription): number {
  return sub.frequency === 'annual'
    ? sub.currentAmount / 12
    : sub.frequency === 'quarterly'
      ? sub.currentAmount / 3
      : sub.currentAmount;
}

const SUBCAT_COLORS: Record<string, string> = {
  'AI': '#7c3aed',
  'Streaming & Media': '#0891b2',
  'Software & Dev Tools': '#2563eb',
  'Security & Privacy': '#dc2626',
  'Cloud & Storage': '#6366f1',
  'Health & Fitness': '#059669',
  'Creators & Content': '#d97706',
  'Transport': '#0284c7',
  'Other': '#78716c',
};

export function OverlapCalculator() {
  const { data: subs } = useSubscriptions();

  // Show ALL subscriptions (active + cancelled) grouped by subcategory
  const allSubs = useMemo(() => subs ?? [], [subs]);

  // Group by subcategory
  const groups = useMemo(() => {
    const map = new Map<string, Subscription[]>();
    for (const sub of allSubs) {
      const subcat = sub.subcategory || 'Other';
      const existing = map.get(subcat) ?? [];
      existing.push(sub);
      map.set(subcat, existing);
    }
    return Array.from(map.entries())
      .map(([subcat, items]) => ({
        subcategory: subcat,
        items: items.sort((a, b) => getMonthly(b) - getMonthly(a)),
      }))
      .filter((g) => g.items.length > 0)
      .sort((a, b) => {
        const aTotal = a.items.reduce((s, i) => s + getMonthly(i), 0);
        const bTotal = b.items.reduce((s, i) => s + getMonthly(i), 0);
        return bTotal - aTotal;
      });
  }, [allSubs]);

  // Which subs are "kept": active ones default to checked, cancelled to unchecked.
  // Only user toggles are stored; defaults are derived, so new subs need no syncing.
  const [overrides, setOverrides] = useState<Map<number, boolean>>(() => new Map());
  const kept = useMemo(() => {
    const m = new Map<number, boolean>();
    for (const sub of allSubs) {
      m.set(sub.id, overrides.get(sub.id) ?? sub.status === 'active');
    }
    return m;
  }, [allSubs, overrides]);

  const toggle = (id: number) => {
    setOverrides((prev) => {
      const next = new Map(prev);
      next.set(id, !kept.get(id));
      return next;
    });
  };

  // Savings = active subscriptions the user unticks. Ones that already stopped cost nothing,
  // so cancelling them again saves nothing.
  const savings = useMemo(() => {
    let total = 0;
    for (const sub of allSubs) {
      if (sub.status === 'active' && !kept.get(sub.id)) {
        total += getMonthly(sub);
      }
    }
    return total;
  }, [allSubs, kept]);

  const annualSavings = savings * 12;

  if (allSubs.length === 0) {
    return (
      <div className="flex h-48 flex-col items-center justify-center gap-2 text-sm text-stone-400">
        <Layers className="size-5" />
        No subscriptions to analyze
      </div>
    );
  }

  return (
    <div>
      {/* Header */}
      <div className="mb-1 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Layers className="size-4 text-sage-600" />
          <h3 className="text-sm font-semibold text-stone-700">Overlap & Savings Calculator</h3>
        </div>
        <div className="text-right">
          {savings > 0 ? (
            <span className="text-sm">
              potential savings{' '}
              <span className="font-bold text-emerald-700">{formatCurrency(savings)}/mo</span>
              <span className="ml-1 text-xs text-stone-400">
                ({formatCurrency(annualSavings)}/yr)
              </span>
            </span>
          ) : (
            <span className="text-xs text-stone-400">toggle to calculate savings</span>
          )}
        </div>
      </div>

      <p className="mb-4 text-xs text-stone-400">
        Click subscriptions to toggle keep/cancel — see how much you could save
      </p>

      {/* Groups */}
      <div className="flex flex-col gap-5">
        {groups.map(({ subcategory, items }) => {
          const groupSavings = items
            .filter((s) => s.status === 'active' && !kept.get(s.id))
            .reduce((sum, s) => sum + getMonthly(s), 0);

          const dotColor = SUBCAT_COLORS[subcategory] ?? SUBCAT_COLORS['Other'];

          return (
            <div key={subcategory}>
              {/* Group header */}
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span
                    className="inline-block size-2.5 rounded-full"
                    style={{ backgroundColor: dotColor }}
                  />
                  <span className="text-sm font-semibold text-stone-700">{subcategory}</span>
                  <span className="text-xs text-stone-400">
                    {items.length} subscription{items.length !== 1 ? 's' : ''}
                  </span>
                </div>
                {groupSavings > 0 && (
                  <span className="text-xs font-semibold text-emerald-600">
                    save {formatCurrency(groupSavings)}/mo
                  </span>
                )}
              </div>

              {/* Items */}
              <div className="flex flex-col gap-0.5">
                {items.map((sub) => {
                  const monthly = getMonthly(sub);
                  const isKept = kept.get(sub.id) ?? false;
                  return (
                    <label
                      key={sub.id}
                      className={`flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 transition-all ${
                        isKept
                          ? 'bg-sage-50/70 hover:bg-sage-50'
                          : 'hover:bg-stone-50'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          checked={isKept}
                          onChange={() => toggle(sub.id)}
                          className="size-4 rounded border-stone-300 text-sage-600 focus:ring-sage-500"
                        />
                        <div>
                          <span
                            className={`text-sm ${
                              isKept ? 'font-medium text-stone-700' : 'text-stone-400 line-through'
                            }`}
                          >
                            {sub.merchantName}
                          </span>
                          {isKept && sub.subcategory && (
                            <span className="ml-1.5 text-xs text-stone-400">
                              ({sub.subcategory})
                            </span>
                          )}
                        </div>
                      </div>
                      <span
                        className={`text-sm tabular-nums ${
                          isKept ? 'font-medium text-stone-700' : 'text-stone-300 line-through'
                        }`}
                      >
                        {formatCurrency(monthly)}/mo
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
