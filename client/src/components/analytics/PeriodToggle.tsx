import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { PERIODS, type Period } from '@/utils/periodRanges.js';

interface PeriodToggleProps {
  period: Period;
  onChange: (period: Period) => void;
}

export function PeriodToggle({ period, onChange }: PeriodToggleProps) {
  return (
    <ToggleGroup
      type="single"
      value={period}
      onValueChange={(val) => { if (val) onChange(val as Period); }}
      size="sm"
      className="rounded-lg bg-stone-100 p-0.5"
    >
      {PERIODS.map((p) => (
        <ToggleGroupItem
          key={p.value}
          value={p.value}
          className="rounded-md px-3 py-1 text-xs font-medium text-stone-500 data-[state=on]:bg-sage-600 data-[state=on]:text-white data-[state=on]:shadow-sm"
        >
          {p.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
