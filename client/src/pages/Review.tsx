import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowRight, CheckCircle2, Circle, RefreshCw, Wand2 } from 'lucide-react';
import { PageLayout } from '@/components/layout/PageLayout';
import { CategoryBadge } from '@/components/transactions/CategoryBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useReviewInbox } from '@/hooks/useReview';
import { useAutoCategorize, useReEnrichTransactions, useUpdateCategory } from '@/hooks/useTransactions';
import { useDateContext, MONTH_NAMES } from '@/contexts/DateContext';
import { formatCurrency } from '@/utils/formatCurrency';
import { formatDateSwiss } from '@/utils/formatDate';
import { SOURCE_LABELS } from '@/utils/constants';
import { cn } from '@/utils/cn';
import type { ReviewIssueGroup, ReviewIssueTransaction } from '@/api/review';

function monthRange(year: number, month: number) {
  const padded = String(month).padStart(2, '0');
  const lastDay = new Date(year, month, 0).getDate();
  return {
    dateFrom: `${year}-${padded}-01`,
    dateTo: `${year}-${padded}-${String(lastDay).padStart(2, '0')}`,
  };
}

function severityIcon(severity: ReviewIssueGroup['severity']) {
  if (severity === 'action') return <Circle className="size-4 text-rose-600" />;
  if (severity === 'warning') return <AlertTriangle className="size-4 text-amber-600" />;
  return <CheckCircle2 className="size-4 text-stone-500" />;
}

function severityClass(severity: ReviewIssueGroup['severity']) {
  if (severity === 'action') return 'border-rose-200 bg-rose-50 text-rose-700';
  if (severity === 'warning') return 'border-amber-200 bg-amber-50 text-amber-700';
  return 'border-stone-200 bg-stone-50 text-stone-700';
}

function IssueTransactionRows({
  group,
  onCategoryChange,
}: {
  group: ReviewIssueGroup;
  onCategoryChange: (id: number, category: string) => void;
}) {
  if (group.transactions.length === 0) {
    return (
      <div className="flex h-20 items-center justify-center text-sm text-stone-400">
        Nothing to review here.
      </div>
    );
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Date</TableHead>
          <TableHead>Source</TableHead>
          <TableHead>Description</TableHead>
          <TableHead>Category</TableHead>
          <TableHead className="text-right">Amount</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {group.transactions.map((tx: ReviewIssueTransaction) => (
          <TableRow key={`${group.id}-${tx.id}`}>
            <TableCell className="text-stone-600">{formatDateSwiss(tx.date)}</TableCell>
            <TableCell>
              <Badge variant="outline">{SOURCE_LABELS[tx.source] ?? tx.source}</Badge>
            </TableCell>
            <TableCell className="max-w-[22rem]">
              <div className="truncate font-medium text-stone-800">{tx.merchant ?? tx.description}</div>
              {tx.merchant && tx.description !== tx.merchant && (
                <div className="truncate text-xs text-stone-400">{tx.description}</div>
              )}
            </TableCell>
            <TableCell>
              <CategoryBadge
                category={tx.category}
                onCategoryChange={
                  group.id === 'uncategorized'
                    ? (category) => onCategoryChange(tx.id, category)
                    : undefined
                }
                readonly={group.id !== 'uncategorized'}
              />
            </TableCell>
            <TableCell className="text-right">
              <div className={cn('font-medium tabular-nums', tx.amount > 0 ? 'text-emerald-700' : 'text-stone-800')}>
                {tx.amount > 0 ? '+' : '-'}{formatCurrency(Math.abs(tx.amount), tx.currency)}
              </div>
              {tx.currency !== 'CHF' && tx.amountChf !== null && (
                <div className="text-xs text-stone-400">{formatCurrency(Math.abs(tx.amountChf), 'CHF')}</div>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export default function Review() {
  const navigate = useNavigate();
  const { year, month } = useDateContext();
  const range = useMemo(() => monthRange(year, month), [year, month]);
  const { data: inbox, isLoading } = useReviewInbox(range);
  const updateCategory = useUpdateCategory();
  const reEnrich = useReEnrichTransactions();
  const autoCategorize = useAutoCategorize();
  const auto = autoCategorize.data;
  const monthName = MONTH_NAMES[month - 1];

  function handleCategoryChange(id: number, category: string) {
    updateCategory.mutate({ id, category });
  }

  return (
    <PageLayout
      title="Review Inbox"
      description={`Data cleanup for ${monthName} ${year}`}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {auto && (
            <span className="text-xs text-stone-600" role="status">
              {auto.total === 0
                ? 'Nothing uncategorised.'
                : `${auto.categorized} of ${auto.total} categorised` +
                  (auto.retyped > 0 ? `, ${auto.retyped} re-typed` : '') +
                  (auto.treatmentsApplied > 0 ? `, ${auto.treatmentsApplied} split as before` : '') +
                  (auto.remaining > 0 ? ` — ${auto.remaining} need you` : '')}
            </span>
          )}
          <Button
            size="sm"
            onClick={() => autoCategorize.mutate()}
            disabled={autoCategorize.isPending}
            title="Label uncategorised transactions from your rules and from how each merchant was labelled before"
          >
            <Wand2 data-icon="inline-start" />
            {autoCategorize.isPending ? 'Categorising…' : 'Auto-categorise'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => reEnrich.mutate()}
            disabled={reEnrich.isPending}
          >
            <RefreshCw data-icon="inline-start" />
            Re-enrich FX
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        {isLoading ? (
          <>
            <div className="grid gap-4 md:grid-cols-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-24 rounded-2xl" />
              ))}
            </div>
            <Skeleton className="h-96 rounded-2xl" />
          </>
        ) : (
          <>
            <div className="grid gap-4 md:grid-cols-3">
              <Card>
                <CardContent className="px-5 py-5">
                  <p className="text-xs font-medium uppercase tracking-wider text-stone-400">Open issues</p>
                  <p className="mt-1 text-3xl font-semibold text-stone-900">{inbox?.totalIssues ?? 0}</p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="px-5 py-5">
                  <p className="text-xs font-medium uppercase tracking-wider text-stone-400">Period</p>
                  <p className="mt-1 text-lg font-semibold text-stone-900">{monthName} {year}</p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="px-5 py-5">
                  <p className="text-xs font-medium uppercase tracking-wider text-stone-400">Priority</p>
                  <p className="mt-1 text-lg font-semibold text-stone-900">
                    {(inbox?.groups.find((group) => group.count > 0)?.title) ?? 'Clean month'}
                  </p>
                </CardContent>
              </Card>
            </div>

            <div className="flex flex-col gap-5">
              {(inbox?.groups ?? []).map((group) => (
                <Card key={group.id}>
                  <CardHeader className="flex flex-row items-start justify-between gap-4">
                    <div className="flex min-w-0 items-start gap-3">
                      {severityIcon(group.severity)}
                      <div className="min-w-0">
                        <CardTitle className="text-base">{group.title}</CardTitle>
                        <p className="mt-1 text-sm leading-6 text-stone-500">{group.summary}</p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Badge variant="outline" className={severityClass(group.severity)}>
                        {group.count}
                      </Badge>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => navigate(group.actionUrl)}
                      >
                        {group.actionLabel}
                        <ArrowRight data-icon="inline-end" />
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <IssueTransactionRows group={group} onCategoryChange={handleCategoryChange} />
                  </CardContent>
                </Card>
              ))}
            </div>
          </>
        )}
      </div>
    </PageLayout>
  );
}
