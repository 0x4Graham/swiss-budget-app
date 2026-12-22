import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, Trash2, Link, PiggyBank } from 'lucide-react';
import { PageLayout } from '@/components/layout/PageLayout';
import {
  usePillar3a,
  useContributions,
  useCreatePillar3aAccount,
  useDeletePillar3aAccount,
  useAddContribution,
} from '@/hooks/usePillar3a';
import { useMortgage } from '@/hooks/useMortgage';
import { formatCurrency } from '@/utils/formatCurrency';
import { formatDate } from '@/utils/formatDate';
import { cn } from '@/utils/cn';
import type { Pillar3aAccount } from '@/api/pillar3a';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
  SelectGroup,
} from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Separator } from '@/components/ui/separator';
import { toLocalIsoDate } from '@/utils/formatDate';

// ---- Schemas ----
const accountSchema = z.object({
  provider: z.string().min(1, 'Provider is required'),
  accountNumber: z.string().optional(),
  strategy: z.string().optional(),
  currentBalance: z.coerce.number().min(0).optional(),
  linkedMortgageId: z.coerce.number().int().positive().optional().nullable(),
});

const contributionSchema = z.object({
  amount: z.coerce.number().positive('Amount must be positive'),
  date: z.string().min(1, 'Date is required'),
  mortgageTrancheId: z.coerce.number().int().positive().optional(),
  notes: z.string().optional(),
});

type AccountFormValues = z.infer<typeof accountSchema>;
type ContributionFormValues = z.infer<typeof contributionSchema>;

// ---- Add Account Form ----
function AddAccountForm({ open, onClose }: { open: boolean; onClose: () => void }) {
  const createMutation = useCreatePillar3aAccount();
  const { data: mortgageTranches = [] } = useMortgage();
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<z.input<typeof accountSchema>, unknown, AccountFormValues>({ resolver: zodResolver(accountSchema) });

  const linkedMortgageId = watch('linkedMortgageId');

  async function onSubmit(data: AccountFormValues) {
    const payload = {
      ...data,
      linkedToMortgage: !!data.linkedMortgageId,
    };
    await createMutation.mutateAsync(payload);
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add Pillar 3a Account</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label>Provider</Label>
            <Input
              {...register('provider')}
              placeholder="e.g. VIAC, Frankly, Finpension"
            />
            {errors.provider && (
              <p className="text-xs text-rose-500">{errors.provider.message}</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label>Account Number</Label>
              <Input
                {...register('accountNumber')}
                placeholder="Optional"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label>Current Balance (CHF)</Label>
              <Input
                {...register('currentBalance')}
                type="number"
                placeholder="0"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label>Investment Strategy</Label>
            <Input
              {...register('strategy')}
              placeholder="e.g. Global 100, Conservative"
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label>Indirect Amortization</Label>
            <Select
              value={linkedMortgageId ? String(linkedMortgageId) : 'none'}
              onValueChange={(val) => {
                setValue('linkedMortgageId', val === 'none' ? null : Number(val), {
                  shouldValidate: true,
                });
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Not linked to mortgage" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="none">Not linked to mortgage</SelectItem>
                  {mortgageTranches.map((t) => (
                    <SelectItem key={t.id} value={String(t.id)}>
                      Tranche {t.tranche ?? t.id} — {formatCurrency(t.principal)} @ {(t.interestRate * 100).toFixed(2)}%
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <p className="text-xs text-stone-400">
              Link this 3a to a mortgage tranche for indirect amortization projection
            </p>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={createMutation.isPending}
            >
              {createMutation.isPending ? 'Saving...' : 'Add Account'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---- Contribution Dialog ----
function ContributionDialog({
  account,
  open,
  onClose,
}: {
  account: Pillar3aAccount;
  open: boolean;
  onClose: () => void;
}) {
  const addContribution = useAddContribution();
  const { data: mortgageTranches = [] } = useMortgage();
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<z.input<typeof contributionSchema>, unknown, ContributionFormValues>({
    resolver: zodResolver(contributionSchema),
    defaultValues: {
      date: toLocalIsoDate(),
      mortgageTrancheId: account.linkedMortgageId ?? undefined,
    },
  });
  const mortgageTrancheId = watch('mortgageTrancheId');

  async function onSubmit(data: ContributionFormValues) {
    await addContribution.mutateAsync({
      id: account.id,
      amount: data.amount,
      date: data.date,
      mortgageTrancheId: data.mortgageTrancheId || undefined,
      notes: data.notes || undefined,
    });
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Add Contribution</DialogTitle>
          <DialogDescription>To {account.provider}</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label>Amount (CHF)</Label>
              <Input
                {...register('amount')}
                type="number"
                step="0.01"
                placeholder="500.00"
              />
              {errors.amount && (
                <p className="text-xs text-rose-500">{errors.amount.message}</p>
              )}
            </div>
            <div className="flex flex-col gap-2">
              <Label>Date</Label>
              <Input
                {...register('date')}
                type="date"
              />
              {errors.date && (
                <p className="text-xs text-rose-500">{errors.date.message}</p>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label>Tag to Mortgage Tranche</Label>
            <Select
              value={mortgageTrancheId ? String(mortgageTrancheId) : 'none'}
              onValueChange={(val) =>
                setValue(
                  'mortgageTrancheId',
                  val === 'none' ? undefined : Number(val),
                  { shouldValidate: true },
                )
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="No tranche" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="none">No tranche</SelectItem>
                  {mortgageTranches.map((t) => (
                    <SelectItem key={t.id} value={String(t.id)}>
                      Tranche {t.tranche ?? t.id} — {formatCurrency(t.principal)}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <p className="text-xs text-stone-400">
              Tag this contribution as indirect amortization against a tranche
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <Label>Notes</Label>
            <Input
              {...register('notes')}
              placeholder="e.g. Monthly standing order"
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={addContribution.isPending}
            >
              {addContribution.isPending ? 'Adding...' : 'Add'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---- Tranche label helper ----
function trancheLabel(tranche: { tranche: number | null; rateType: string | null }): string {
  const type = tranche.rateType?.toUpperCase() ?? 'Fixed';
  const num = tranche.tranche ?? '?';
  return `${type} #${num}`;
}

// ---- Account Card ----
function AccountCard({ account, annualLimit, trancheMap }: { account: Pillar3aAccount; annualLimit: number; trancheMap: Map<number, { tranche: number | null; rateType: string | null }> }) {
  const [showContribution, setShowContribution] = useState(false);
  const deleteMutation = useDeletePillar3aAccount();
  const { data: contributions = [] } = useContributions(account.id);

  const ytd = account.ytdContribution ?? 0;
  const pct = Math.min((ytd / annualLimit) * 100, 100);

  return (
    <Card>
      <CardContent className="p-6">
        <div className="flex items-start justify-between">
          <div>
            <div className="flex items-center gap-2">
              <p className="text-base font-semibold text-stone-900">{account.provider}</p>
              {account.linkedToMortgage && account.linkedMortgageId && (
                <span className="flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700" title="Linked for indirect amortization">
                  <Link className="size-3" />
                  {trancheMap.has(account.linkedMortgageId) ? trancheLabel(trancheMap.get(account.linkedMortgageId)!) : `Tranche #${account.linkedMortgageId}`}
                </span>
              )}
              {account.isExcluded && (
                <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs font-medium text-stone-400">
                  Excluded from totals
                </span>
              )}
            </div>
            {account.accountNumber && (
              <p className="text-xs text-stone-400">{account.accountNumber}</p>
            )}
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => deleteMutation.mutate(account.id)}
            disabled={deleteMutation.isPending}
            className="text-stone-400 hover:text-rose-500"
          >
            <Trash2 className="size-4" />
          </Button>
        </div>

        <p className="mt-3 text-2xl font-bold text-stone-900">
          {formatCurrency(account.currentBalance ?? 0)}
        </p>

        {account.strategy && (
          <p className="mt-1 text-xs text-stone-500">Strategy: {account.strategy}</p>
        )}

        {/* YTD Progress */}
        <div className="mt-4">
          <div className="flex items-baseline justify-between text-xs">
            <span className="text-stone-500">YTD Contributions</span>
            <span className="font-medium text-stone-700">
              {formatCurrency(ytd)} / {formatCurrency(annualLimit)}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-stone-100">
            <div
              className={cn(
                'h-full rounded-full transition-all',
                pct >= 100 ? 'bg-emerald-500' : 'bg-stone-500',
              )}
              style={{ width: `${pct}%` }}
            />
          </div>
          <p className="mt-0.5 text-xs text-stone-400">{pct.toFixed(0)}% of annual limit</p>
        </div>

        {/* Contribution History */}
        {contributions.length > 0 && (
          <>
            <Separator className="my-4" />
            <p className="mb-2 text-xs font-medium text-stone-600">Contributions</p>
            <div className="flex flex-col gap-1.5">
              {contributions.map((c) => (
                <div key={c.id} className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="text-stone-500">{formatDate(c.date)}</span>
                    {c.mortgageTrancheId && (
                      <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-600">
                        {trancheMap.has(c.mortgageTrancheId) ? trancheLabel(trancheMap.get(c.mortgageTrancheId)!) : `T${c.mortgageTrancheId}`}
                      </span>
                    )}
                    {c.notes && (
                      <span className="text-stone-400">{c.notes}</span>
                    )}
                  </div>
                  <span className="font-medium text-stone-800">{formatCurrency(c.amount)}</span>
                </div>
              ))}
            </div>
          </>
        )}

        <Button
          variant="outline"
          className="mt-4 w-full"
          onClick={() => setShowContribution(true)}
        >
          <Plus className="size-3.5" />
          Add Contribution
        </Button>

        <ContributionDialog
          account={account}
          open={showContribution}
          onClose={() => setShowContribution(false)}
        />
      </CardContent>
    </Card>
  );
}

// ---- Main Page ----
export default function Pillar3a() {
  const { data, isLoading } = usePillar3a();
  const { data: mortgageTranches = [] } = useMortgage();
  const [showAdd, setShowAdd] = useState(false);

  const accounts = data?.accounts ?? [];
  const meta = data?.meta;

  // Build lookup for tranche ID → label info
  const trancheMap = new Map(
    mortgageTranches.map((t) => [t.id, { tranche: t.tranche, rateType: t.rateType }]),
  );
  const annualLimit = meta?.limit ?? 7258;
  const limitYear = meta?.year ?? 2026;
  const totalYtd = meta?.totalYtd ?? 0;
  const totalBalance = accounts
    .filter((a) => !a.isExcluded)
    .reduce((sum, a) => sum + (a.currentBalance ?? 0), 0);
  const globalPct = Math.min((totalYtd / annualLimit) * 100, 100);

  return (
    <PageLayout
      title="Pillar 3a"
      description="Retirement savings tracking and annual contribution limits"
      actions={
        <Button onClick={() => setShowAdd(true)}>
          <Plus className="size-4" />
          Add Account
        </Button>
      }
    >
      <div className="flex flex-col gap-6">
        {/* Summary */}
        <Card>
          <CardContent className="p-6">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-stone-400">
                  Total Pillar 3a
                </p>
                <p className="mt-1.5 text-3xl font-bold text-stone-900">
                  {formatCurrency(totalBalance)}
                </p>
                <p className="mt-1 text-sm text-stone-500">{accounts.length} account(s)</p>
              </div>
              <PiggyBank className="size-8 text-stone-300" />
            </div>

            <div className="mt-5">
              <div className="flex items-baseline justify-between text-sm">
                <span className="font-medium text-stone-700">Annual Contribution Progress</span>
                <span className="text-stone-500">
                  {formatCurrency(totalYtd)} / {formatCurrency(annualLimit)} ({limitYear} limit)
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-stone-100">
                <div
                  className={cn(
                    'h-full rounded-full transition-all',
                    globalPct >= 100 ? 'bg-emerald-500' : 'bg-stone-500',
                  )}
                  style={{ width: `${globalPct}%` }}
                />
              </div>
              <div className="mt-1.5 flex justify-between text-xs text-stone-400">
                <span>{globalPct.toFixed(0)}% contributed</span>
                <span>
                  {formatCurrency(Math.max(0, annualLimit - totalYtd))} remaining
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Account cards */}
        {isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {[1, 2].map((i) => (
              <Skeleton key={i} className="h-56 rounded-xl" />
            ))}
          </div>
        ) : accounts.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center p-16 text-center">
              <PiggyBank className="size-10 text-stone-300" />
              <p className="mt-3 text-stone-600 font-medium">No accounts yet</p>
              <p className="mt-1 text-sm text-stone-400">
                Add your VIAC, Frankly, or Finpension accounts to start tracking.
              </p>
              <Button
                onClick={() => setShowAdd(true)}
                className="mt-5"
              >
                Add Account
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {accounts.map((account) => (
              <AccountCard key={account.id} account={account} annualLimit={annualLimit} trancheMap={trancheMap} />
            ))}
          </div>
        )}

        <AddAccountForm open={showAdd} onClose={() => setShowAdd(false)} />
      </div>
    </PageLayout>
  );
}
