import { cn } from '@/utils/cn';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { IMPORT_SOURCES } from './importSources';

interface ImportSourceSelectorProps {
  selected: string | null;
  onSelect: (source: string) => void;
}

export function ImportSourceSelector({ selected, onSelect }: ImportSourceSelectorProps) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {IMPORT_SOURCES.map((source) => (
        <Card
          key={source.id}
          onClick={() => onSelect(source.id)}
          className={cn(
            'group relative cursor-pointer flex flex-col items-start gap-3 p-4 text-left transition-all',
            selected === source.id
              ? 'border-stone-800 bg-stone-800 shadow-md ring-stone-800'
              : 'hover:shadow-sm',
          )}
        >
          {/* Icon */}
          <div
            className="flex size-9 items-center justify-center rounded-lg text-sm font-bold text-white"
            style={{ backgroundColor: source.color }}
          >
            {source.icon}
          </div>

          {/* Text */}
          <div>
            <p
              className={cn(
                'text-sm font-semibold',
                selected === source.id ? 'text-white' : 'text-stone-800',
              )}
            >
              {source.label}
            </p>
            <p
              className={cn(
                'mt-0.5 text-xs leading-snug',
                selected === source.id ? 'text-stone-300' : 'text-stone-500',
              )}
            >
              {source.description}
            </p>
          </div>

          {/* Format tag */}
          <Badge
            variant="secondary"
            className={cn(
              'absolute right-3 top-3 text-[10px] uppercase tracking-wide',
              selected === source.id
                ? 'bg-stone-700 text-stone-200'
                : 'bg-stone-100 text-stone-500',
            )}
          >
            {source.format}
          </Badge>
        </Card>
      ))}
    </div>
  );
}
