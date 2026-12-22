import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, FileUp, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { applyExpenseMatches, previewExpenseReport, type ExpenseMatch, type ExpenseMatchStatus, type ExpenseReportPreview } from '@/api/workExpenses';
import { formatDateSwiss } from '@/utils/formatDate';
import { formatNumber } from '@/utils/formatCurrency';
import { SOURCE_LABELS } from '@/utils/constants';
import { cn } from '@/utils/cn';

const STATUS: Record<ExpenseMatchStatus, { label: string; chip: string; hint: string }> = {
  matched: { label: 'Matched', chip: 'border-sage-200 bg-sage-50 text-sage-700', hint: 'Same amount and merchant' },
  'amount-only': { label: 'Same amount', chip: 'border-sage-200 bg-sage-50 text-sage-700', hint: 'Same amount; the statement shows a different name' },
  possible: { label: 'Check', chip: 'border-amber-200 bg-amber-50 text-amber-800', hint: 'Same merchant, different amount' },
  already: { label: 'Already flagged', chip: 'border-stone-200 bg-stone-50 text-stone-600', hint: 'Already a work expense' },
  unmatched: { label: 'No payment found', chip: 'border-rose-200 bg-rose-50 text-rose-700', hint: 'No card payment for this amount near this date' },
};

const money = (amount: number, currency: string) => `${currency} ${formatNumber(Math.abs(amount))}`;

function errorMessage(err: unknown): string {
  const fromApi = (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message;
  return fromApi ?? (err instanceof Error ? err.message : 'Upload failed');
}

/** Lines ticked by default: exact amount matches. "Check" lines wait for a deliberate tick. */
const defaultSelection = (lines: ExpenseMatch[]) =>
  new Set(lines.filter((m) => m.transaction && (m.status === 'matched' || m.status === 'amount-only')).map((m) => m.transaction!.id));

/**
 * Upload an expense report and flag the payments behind it as work expenses in one go.
 * The upload only proposes matches; nothing changes until the button is pressed.
 */
export function ExpenseReportUpload() {
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<ExpenseReportPreview | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [dragging, setDragging] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const upload = useMutation({
    mutationFn: previewExpenseReport,
    onSuccess: (data) => {
      setPreview(data);
      setSelected(defaultSelection(data.lines));
      setDone(null);
    },
  });
  const apply = useMutation({
    mutationFn: applyExpenseMatches,
    onSuccess: ({ flagged }) => {
      setDone(`${flagged} payment${flagged === 1 ? '' : 's'} marked as work expenses.`);
      setPreview(null);
      // Work flags change spending everywhere.
      void queryClient.invalidateQueries();
    },
  });

  function choose(files: FileList | null) {
    const file = files?.[0];
    if (file) upload.mutate(file);
    if (input.current) input.current.value = '';
  }
  function toggle(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const unmatched = preview?.counts.unmatched ?? 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-600">Upload an expense report</span>
          {preview && (
            <Button variant="ghost" size="sm" onClick={() => setPreview(null)}>
              <X /> Discard
            </Button>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {!preview && (
          <>
            <button
              type="button"
              onClick={() => input.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                choose(e.dataTransfer.files);
              }}
              disabled={upload.isPending}
              className={cn(
                'flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-stone-300 bg-white/50 px-6 py-8 text-center transition-colors hover:border-sage-400 hover:bg-sage-50/40',
                dragging && 'border-sage-500 bg-sage-50',
              )}
            >
              <FileUp className="size-6 text-stone-500" aria-hidden />
              <span className="text-sm font-medium text-stone-800">
                {upload.isPending ? 'Reading report…' : 'Drop the Expensify CSV here, or click to choose it'}
              </span>
              <span className="max-w-md text-xs leading-5 text-stone-500">
                Each line is matched to the card payment behind it, so the whole trip can be marked as work expenses at once.
                Nothing changes until you confirm.
              </span>
            </button>
            <input ref={input} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => choose(e.target.files)} />
          </>
        )}

        {upload.isError && <p className="text-sm text-rose-700" role="alert">{errorMessage(upload.error)}</p>}
        {apply.isError && <p className="text-sm text-rose-700" role="alert">{errorMessage(apply.error)}</p>}
        {done && (
          <p className="flex items-center gap-2 text-sm text-[var(--color-positive)]" role="status">
            <CheckCircle2 className="size-4" /> {done}
          </p>
        )}

        {preview && (
          <>
            <p className="text-sm text-stone-600">
              <span className="font-medium text-stone-900">{preview.fileName}</span> — {preview.lines.length} lines
              {preview.reportTotal != null && <> totalling {formatNumber(preview.reportTotal)} in the report’s currency</>}.{' '}
              {preview.counts.matched + preview.counts['amount-only']} matched
              {preview.counts.already > 0 && <>, {preview.counts.already} already flagged</>}
              {preview.counts.possible > 0 && <>, {preview.counts.possible} to check</>}
              {unmatched > 0 && <>, {unmatched} without a payment</>}.
            </p>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[44rem] text-sm">
                <thead>
                  <tr className="border-b border-stone-200 text-left text-[11px] uppercase tracking-wider text-stone-500">
                    <th className="w-8 py-2" />
                    <th className="py-2 pr-3 font-medium">Report line</th>
                    <th className="py-2 pr-3 text-right font-medium">Charged</th>
                    <th className="py-2 pr-3 font-medium">Card payment</th>
                    <th className="py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200/70">
                  {preview.lines.map(({ line, status, transaction: tx }) => {
                    const selectable = tx != null && status !== 'already';
                    return (
                      <tr key={line.index} className="align-top">
                        <td className="py-2.5">
                          {selectable && (
                            <input
                              type="checkbox"
                              className="size-4 accent-[var(--color-sage-600)]"
                              checked={selected.has(tx.id)}
                              onChange={() => toggle(tx.id)}
                              aria-label={`Mark the ${line.merchant} payment as a work expense`}
                            />
                          )}
                        </td>
                        <td className="py-2.5 pr-3">
                          <p className="font-medium text-stone-900">{line.merchant}</p>
                          <p className="text-xs text-stone-500">
                            {formatDateSwiss(line.date)}
                            {line.description && <> · {line.description}</>}
                          </p>
                        </td>
                        <td className="whitespace-nowrap py-2.5 pr-3 text-right tabular-nums text-stone-800">
                          {money(line.originalAmount, line.originalCurrency)}
                        </td>
                        <td className="py-2.5 pr-3">
                          {tx ? (
                            <>
                              <p className="text-stone-800">{tx.merchant ?? tx.description}</p>
                              <p className="text-xs tabular-nums text-stone-500">
                                {formatDateSwiss(tx.date)} · {SOURCE_LABELS[tx.source] ?? tx.source} ·{' '}
                                {tx.foreignCurrency && tx.foreignAmount != null
                                  ? money(tx.foreignAmount, tx.foreignCurrency)
                                  : money(tx.amount, tx.currency)}
                                {tx.amountChf != null && tx.currency !== 'CHF' && <> · {money(tx.amountChf, 'CHF')}</>}
                              </p>
                            </>
                          ) : (
                            <p className="text-xs leading-5 text-stone-500">
                              Nothing for {money(line.originalAmount, line.originalCurrency)} around this date — is that card’s
                              statement imported?
                            </p>
                          )}
                        </td>
                        <td className="py-2.5">
                          <span
                            className={cn('whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium', STATUS[status].chip)}
                            title={STATUS[status].hint}
                          >
                            {STATUS[status].label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {preview.errors.length > 0 && (
              <ul className="text-xs text-amber-800">
                {preview.errors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs leading-5 text-stone-500">
                {unmatched > 0
                  ? 'Lines without a payment can be matched later: import the missing statement and upload this report again.'
                  : 'Uploading the same report again is safe — payments already flagged are skipped.'}
              </p>
              <Button disabled={selected.size === 0 || apply.isPending} onClick={() => apply.mutate([...selected])}>
                {apply.isPending ? 'Marking…' : `Mark ${selected.size} as work expense${selected.size === 1 ? '' : 's'}`}
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
