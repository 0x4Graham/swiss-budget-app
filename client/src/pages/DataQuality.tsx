import { useQuery } from '@tanstack/react-query';
import { PageLayout } from '@/components/layout/PageLayout';
import { fetchDataQuality, fetchSourceFreshness } from '@/api/dataQuality';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

export default function DataQuality() {
  const { data } = useQuery({ queryKey: ['data-quality'], queryFn: fetchDataQuality });
  const { data: freshness = [] } = useQuery({ queryKey: ['data-quality', 'freshness'], queryFn: fetchSourceFreshness });
  const overdue = freshness.filter((s) => s.status !== 'ok').length;
  const checks = [
    ['Uncategorized', data?.uncategorizedCount ?? 0],
    ['Missing CHF', data?.missingChfCount ?? 0],
    ['Unlinked', data?.unlinkedCount ?? 0],
    ['Duplicates', data?.duplicateCount ?? 0],
    ['Missing balances', data?.accountsMissingBalance ?? 0],
    ['Stale prices', data?.stalePriceCount ?? 0],
  ] as const;

  return (
    <PageLayout title="Data Quality" description="Health checks for imports, accounts, FX, and market data">
      <div className="flex flex-col gap-5">
        <div className="grid gap-4 md:grid-cols-3">
          <Card><CardContent className="p-5"><p className="text-xs uppercase tracking-wider text-stone-400">Score</p><p className="text-4xl font-semibold text-stone-900">{data?.score ?? 0}</p></CardContent></Card>
          <Card><CardContent className="p-5"><p className="text-xs uppercase tracking-wider text-stone-400">Transactions</p><p className="text-4xl font-semibold text-stone-900">{data?.transactionCount ?? 0}</p></CardContent></Card>
          <Card><CardContent className="p-5"><p className="text-xs uppercase tracking-wider text-stone-400">Issues</p><p className="text-4xl font-semibold text-rose-700">{data?.issueCount ?? 0}</p></CardContent></Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Source freshness</CardTitle>
            <p className="text-sm text-stone-500">
              {overdue === 0 ? 'Every feed is within its expected update window.' : `${overdue} of ${freshness.length} feeds are overdue — totals that use them may be out of date.`}
            </p>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {freshness.map((s) => (
              <div key={`${s.group}-${s.source}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg border border-stone-200 px-3 py-2 text-sm">
                <div className="min-w-0">
                  <span className="font-medium text-stone-800">{s.source}</span>
                  <span className="ml-2 text-xs text-stone-400">{s.group}</span>
                  {s.status !== 'ok' && <p className="text-xs text-stone-500">{s.hint}</p>}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-stone-500">
                    {s.lastUpdated ? `${s.lastUpdated.slice(0, 10)} · ${s.ageDays}d ago` : 'never'}
                  </span>
                  <Badge
                    variant="outline"
                    className={s.status === 'ok' ? 'border-emerald-200 text-emerald-700' : s.status === 'stale' ? 'border-amber-300 text-amber-800' : 'border-rose-300 text-rose-700'}
                  >
                    {s.status === 'ok' ? 'fresh' : s.status === 'stale' ? `stale (>${s.expectedEveryDays}d)` : 'missing'}
                  </Badge>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Checks</CardTitle></CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-3">
            {checks.map(([label, count]) => (
              <div key={label} className="flex items-center justify-between rounded-lg border border-stone-200 px-3 py-3">
                <span className="text-sm text-stone-600">{label}</span>
                <Badge variant="outline">{count}</Badge>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Latest Imports</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-2">
            {(data?.latestImports ?? []).map((batch) => (
              <div key={batch.id} className="flex items-center justify-between gap-3 rounded-lg border border-stone-200 px-3 py-2 text-sm">
                <span className="truncate">{batch.fileName}</span>
                <span className="text-stone-500">{batch.source} · {batch.transactionCount ?? 0} tx</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </PageLayout>
  );
}
