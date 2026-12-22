import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageLayout } from '@/components/layout/PageLayout';
import { fetchReconciliation, saveStatementBalance } from '@/api/reconciliation';
import { useDateContext, MONTH_NAMES } from '@/contexts/DateContext';
import { formatCurrency } from '@/utils/formatCurrency';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/utils/cn';

export default function Reconciliation() {
  const { year, month } = useDateContext();
  const queryClient = useQueryClient();
  const [drafts, setDrafts] = useState<Record<number, { opening: string; closing: string }>>({});
  const { data } = useQuery({
    queryKey: ['reconciliation', year, month],
    queryFn: () => fetchReconciliation(year, month),
  });

  const saveMutation = useMutation({
    mutationFn: saveStatementBalance,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['reconciliation'] }),
  });

  const monthName = MONTH_NAMES[month - 1];

  return (
    <PageLayout title="Reconciliation" description={`Statement checks for ${monthName} ${year}`}>
      <div className="flex flex-col gap-5">
        <div className="grid gap-4 md:grid-cols-3">
          <Card><CardContent className="p-5"><p className="text-xs uppercase tracking-wider text-stone-400">Matched</p><p className="text-2xl font-semibold text-emerald-700">{data?.matchedCount ?? 0}</p></CardContent></Card>
          <Card><CardContent className="p-5"><p className="text-xs uppercase tracking-wider text-stone-400">Off</p><p className="text-2xl font-semibold text-rose-700">{data?.offCount ?? 0}</p></CardContent></Card>
          <Card><CardContent className="p-5"><p className="text-xs uppercase tracking-wider text-stone-400">Missing statements</p><p className="text-2xl font-semibold text-amber-700">{data?.missingCount ?? 0}</p></CardContent></Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Account Statements</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Account</TableHead>
                  <TableHead>Opening</TableHead>
                  <TableHead>Movement</TableHead>
                  <TableHead>Closing</TableHead>
                  <TableHead className="text-right">Difference</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {(data?.accounts ?? []).map((account) => {
                  const draft = drafts[account.accountId];
                  const opening = draft?.opening ?? String(account.statementOpening ?? '');
                  const closing = draft?.closing ?? String(account.statementClosing ?? '');
                  return (
                    <TableRow key={account.accountId}>
                      <TableCell>
                        <div className="font-medium">{account.accountName}</div>
                        <div className="text-xs text-stone-400">{account.source} · {account.transactionCount} tx</div>
                      </TableCell>
                      <TableCell><Input className="w-28" value={opening} onChange={(e) => setDrafts((prev) => ({ ...prev, [account.accountId]: { opening: e.target.value, closing } }))} /></TableCell>
                      <TableCell>{formatCurrency(account.importedMovement, account.currency)}</TableCell>
                      <TableCell><Input className="w-28" value={closing} onChange={(e) => setDrafts((prev) => ({ ...prev, [account.accountId]: { opening, closing: e.target.value } }))} /></TableCell>
                      <TableCell className={cn('text-right font-medium', (account.difference ?? 0) === 0 ? 'text-emerald-700' : 'text-rose-700')}>
                        {account.difference === null ? '—' : formatCurrency(account.difference, account.currency)}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">
                          {account.status === 'matched' ? 'Matched' : account.status === 'off' ? 'Off' : 'Missing'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          onClick={() => saveMutation.mutate({
                            accountId: account.accountId,
                            year,
                            month,
                            openingBalance: Number(opening),
                            closingBalance: Number(closing),
                            currency: account.currency,
                          })}
                          disabled={opening === '' || closing === '' || saveMutation.isPending}
                        >
                          Save
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </PageLayout>
  );
}
