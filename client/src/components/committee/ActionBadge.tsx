import type { Action } from '@/api/committee';
import { Badge } from '@/components/ui/badge';

const STYLES: Record<Action, { label: string; className: string }> = {
  BUY: { label: 'Buy', className: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
  HOLD: { label: 'Hold', className: 'border-stone-300 bg-stone-50 text-stone-700' },
  SELL: { label: 'Sell', className: 'border-rose-200 bg-rose-50 text-rose-800' },
  ABSTAIN: { label: 'No view', className: 'border-dashed border-stone-300 text-stone-600' },
};

export function ActionBadge({ action }: { action: Action }) {
  const { label, className } = STYLES[action];
  return <Badge variant="outline" className={className}>{label}</Badge>;
}
