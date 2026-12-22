import { Link } from 'react-router-dom';
import { ArrowDownRight, ArrowUpRight, CircleAlert } from 'lucide-react';
import { useMonthBrief } from '@/hooks/useInsights';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatNumber } from '@/utils/formatCurrency';
import { cn } from '@/utils/cn';

const chf = (n: number) => `CHF ${formatNumber(Math.round(Math.abs(n)), 0)}`;

interface Props {
  year: number;
  month: number;
}

/**
 * The month in a few lines: a headline, up to three category moves ranked by francs,
 * and anything that needs a decision. A quiet month shows the headline alone.
 */
export function InsightsPanel({ year, month }: Props) {
  const { data: brief, isLoading, isError } = useMonthBrief(year, month);

  if (isLoading) return <Skeleton className="h-24 rounded-[1.5rem]" />;
  if (isError || !brief) return null;

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <div>
          <p
            className={cn(
              'text-lg font-semibold tracking-tight text-stone-900',
              brief.tone === 'positive' && 'text-[var(--color-positive)]',
              brief.tone === 'warning' && 'text-[var(--color-negative)]',
            )}
          >
            {brief.headline}
          </p>
          {brief.context && <p className="mt-0.5 text-sm text-stone-600">{brief.context}</p>}
        </div>

        {brief.movers.length > 0 && (
          <ul className="flex flex-col divide-y divide-stone-200/70 border-t border-stone-200/70">
            {brief.movers.map((m) => {
              const up = m.delta > 0;
              return (
                <li key={m.category} className="flex items-start gap-3 py-2.5">
                  {up ? (
                    <ArrowUpRight className="mt-0.5 size-4 shrink-0 text-[var(--color-negative)]" aria-hidden />
                  ) : (
                    <ArrowDownRight className="mt-0.5 size-4 shrink-0 text-[var(--color-positive)]" aria-hidden />
                  )}
                  <p className="min-w-0 flex-1 text-sm leading-6 text-stone-700">
                    <Link to={m.link.path} className="font-medium text-stone-900 hover:underline">
                      {m.category}
                    </Link>{' '}
                    <span className="tabular-nums">
                      {chf(m.delta)} {up ? 'more' : 'less'} than usual
                    </span>
                    <span className="text-stone-500">
                      {' '}
                      ({chf(m.spent)} vs {chf(m.typical)})
                    </span>
                    {m.drivers && <span className="text-stone-500"> — {m.drivers}</span>}
                  </p>
                </li>
              );
            })}
          </ul>
        )}

        {brief.attention.length > 0 && (
          <ul className="flex flex-col gap-1.5 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-3">
            {brief.attention.map((a) => (
              <li key={a.text} className="flex items-start gap-2.5 text-sm leading-6 text-amber-950">
                <CircleAlert className="mt-1 size-3.5 shrink-0 text-amber-700" aria-hidden />
                <span>
                  {a.text}
                  {a.link && (
                    <>
                      {' '}
                      <Link to={a.link.path} className="font-medium underline underline-offset-2">
                        {a.link.label}
                      </Link>
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
