import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, AlertCircle, PiggyBank } from 'lucide-react';
import { SortableHeader } from '@/components/ui/SortableHeader';
import { useSortable } from '@/hooks/useSortable';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import { PageLayout } from '@/components/layout/PageLayout';
import {
  useMortgage,
  useProjection,
  useCreateMortgage,
  useAddAmortization,
  useAmortizationLog,
} from '@/hooks/useMortgage';
import { formatCurrency } from '@/utils/formatCurrency';
import { formatDate } from '@/utils/formatDate';
import { cn } from '@/utils/cn';
import { usePillar3a } from '@/hooks/usePillar3a';
import type { MortgageTranche } from '@/api/mortgage';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { Separator } from '@/components/ui/separator';
import { toLocalIsoDate } from '@/utils/formatDate';

// ---- Schemas ----
const mortgageSchema = z.object({
  propertyName: z.string().optional(),
  propertyValue: z.coerce.number().positive('Required'),
  purchasePrice: z.coerce.number().positive().optional(),
  tranche: z.coerce.number().int().min(1).max(3),
  principal: z.coerce.number().positive('Required'),
  interestRate: z.coerce.number().min(0.001).max(1, 'Enter as decimal, e.g. 0.015 for 1.5%'),
  rateType: z.string().optional(),
  fixedRateEndDate: z.string().optional(),
  startDate: z.string().min(1, 'Required'),
});

const amortSchema = z.object({
  date: z.string().min(1, 'Required'),
  amount: z.coerce.number().positive('Required'),
  type: z.enum(['direct', 'indirect', 'amortization', 'interest', 'other']),
  notes: z.string().optional(),
});

type MortgageFormValues = z.infer<typeof mortgageSchema>;
type AmortFormValues = z.infer<typeof amortSchema>;

// ---- Setup Wizard ----
function MortgageSetupForm({ onCreated }: { onCreated: () => void }) {
  const createMutation = useCreateMortgage();
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<z.input<typeof mortgageSchema>, unknown, MortgageFormValues>({
    resolver: zodResolver(mortgageSchema),
    defaultValues: { tranche: 1, rateType: 'fixed' },
  });
  const tranche = watch('tranche');
  const rateType = watch('rateType') ?? 'fixed';

  async function onSubmit(data: MortgageFormValues) {
    await createMutation.mutateAsync(data);
    onCreated();
  }

  return (
    <Card className="mx-auto max-w-lg">
      <CardContent className="p-8">
        <h2 className="text-lg font-semibold text-stone-900">Set up your mortgage</h2>
        <p className="mt-1 text-sm text-stone-500">
          Enter your mortgage tranche details. You can add more tranches after.
        </p>

        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label>Property Name</Label>
            <Input
              {...register('propertyName')}
              placeholder="e.g. Zurich Apartment"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label>Property Value (CHF)</Label>
              <Input
                {...register('propertyValue')}
                type="number"
                placeholder="1200000"
              />
              {errors.propertyValue && (
                <p className="text-xs text-rose-500">{errors.propertyValue.message}</p>
              )}
            </div>
            <div className="flex flex-col gap-2">
              <Label>Purchase Price (CHF)</Label>
              <Input
                {...register('purchasePrice')}
                type="number"
                placeholder="1100000"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label>Tranche</Label>
              <Select
                value={String(tranche ?? 1)}
                onValueChange={(val) => setValue('tranche', Number(val), { shouldValidate: true })}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="1">1st Mortgage</SelectItem>
                    <SelectItem value="2">2nd Mortgage</SelectItem>
                    <SelectItem value="3">3rd Mortgage</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-2">
              <Label>Rate Type</Label>
              <Select
                value={rateType}
                onValueChange={(val) => setValue('rateType', val, { shouldValidate: true })}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="fixed">Fixed</SelectItem>
                    <SelectItem value="saron">SARON</SelectItem>
                    <SelectItem value="variable">Variable</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label>Principal (CHF)</Label>
              <Input
                {...register('principal')}
                type="number"
                placeholder="600000"
              />
              {errors.principal && (
                <p className="text-xs text-rose-500">{errors.principal.message}</p>
              )}
            </div>
            <div className="flex flex-col gap-2">
              <Label>Interest Rate (decimal)</Label>
              <Input
                {...register('interestRate')}
                type="number"
                step="0.0001"
                placeholder="0.015"
              />
              {errors.interestRate && (
                <p className="text-xs text-rose-500">{errors.interestRate.message}</p>
              )}
              <p className="text-xs text-stone-400">e.g. 0.015 = 1.5%</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label>Start Date</Label>
              <Input
                {...register('startDate')}
                type="date"
              />
              {errors.startDate && (
                <p className="text-xs text-rose-500">{errors.startDate.message}</p>
              )}
            </div>
            <div className="flex flex-col gap-2">
              <Label>Fixed Rate End Date</Label>
              <Input
                {...register('fixedRateEndDate')}
                type="date"
              />
            </div>
          </div>

          <Button
            type="submit"
            disabled={createMutation.isPending}
            className="mt-2 w-full"
          >
            {createMutation.isPending ? 'Saving...' : 'Save Mortgage Tranche'}
          </Button>

          {createMutation.isError && (
            <p className="text-xs text-rose-500">Failed to save. Please try again.</p>
          )}
        </form>
      </CardContent>
    </Card>
  );
}

// ---- Add Payment Dialog ----
interface AddPaymentFormProps {
  mortgageId: number;
  open: boolean;
  onClose: () => void;
}

function AddPaymentForm({ mortgageId, open, onClose }: AddPaymentFormProps) {
  const addMutation = useAddAmortization();
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<z.input<typeof amortSchema>, unknown, AmortFormValues>({
    resolver: zodResolver(amortSchema),
    defaultValues: {
      date: toLocalIsoDate(),
      type: 'direct',
    },
  });
  const paymentType = watch('type');

  async function onSubmit(data: AmortFormValues) {
    await addMutation.mutateAsync({ mortgageId, ...data });
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Log Amortization Payment</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label>Date</Label>
              <Input
                {...register('date')}
                type="date"
              />
              {errors.date && <p className="text-xs text-rose-500">{errors.date.message}</p>}
            </div>
            <div className="flex flex-col gap-2">
              <Label>Amount (CHF)</Label>
              <Input
                {...register('amount')}
                type="number"
              />
              {errors.amount && (
                <p className="text-xs text-rose-500">{errors.amount.message}</p>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label>Type</Label>
            <Select
              value={paymentType}
              onValueChange={(val) =>
                setValue('type', val as AmortFormValues['type'], { shouldValidate: true })
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="direct">Direct Amortization</SelectItem>
                  <SelectItem value="indirect">Indirect (via 3a)</SelectItem>
                  <SelectItem value="interest">Interest Payment</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-2">
            <Label>Notes</Label>
            <Input
              {...register('notes')}
              placeholder="Optional note"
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
              disabled={addMutation.isPending}
            >
              {addMutation.isPending ? 'Saving...' : 'Log Payment'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---- Tranche Card ----
function TrancheCard({ tranche, propertyValue }: { tranche: MortgageTranche; propertyValue: number }) {
  const [showAddPayment, setShowAddPayment] = useState(false);
  const { data: amortLog = [] } = useAmortizationLog(tranche.id);
  const { sorted: sortedAmort, sortKey: amortSortKey, sortDir: amortSortDir, toggleSort: toggleAmortSort } = useSortable(amortLog, 'date', 'desc');
  const { data: pillar3aData } = usePillar3a();

  const linked3aAccounts = (pillar3aData?.accounts ?? []).filter(
    (a) => a.linkedMortgageId === tranche.id,
  );
  const total3aYtd = linked3aAccounts.reduce((s, a) => s + (a.ytdContribution ?? 0), 0);
  const total3aBalance = linked3aAccounts.reduce((s, a) => s + (a.currentBalance ?? 0), 0);

  const effectiveOutstanding = tranche.principal - total3aBalance;
  const ltv = propertyValue > 0 ? (tranche.principal / propertyValue) * 100 : null;
  const effectiveLtv = propertyValue > 0 ? (effectiveOutstanding / propertyValue) * 100 : null;
  const isSaron = tranche.rateType === 'saron';
  const ratePercent = (tranche.interestRate * 100).toFixed(3);

  return (
    <Card>
      <CardContent className="p-6">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-stone-400">
              Tranche {tranche.tranche ?? 1}
            </p>
            {total3aBalance > 0 ? (
              <>
                <p className="mt-1 text-2xl font-bold text-stone-900">
                  {formatCurrency(effectiveOutstanding)}
                </p>
                <p className="text-xs text-stone-400">
                  {formatCurrency(tranche.principal)} nominal — {formatCurrency(total3aBalance)} 3a offset
                </p>
              </>
            ) : (
              <p className="mt-1 text-2xl font-bold text-stone-900">
                {formatCurrency(tranche.principal)}
              </p>
            )}
          </div>
          <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-medium text-stone-600">
            {isSaron ? 'SARON' : tranche.rateType ?? 'Fixed'}
          </span>
        </div>

        <Separator className="my-4" />

        <div className="grid grid-cols-3 gap-4">
          <div>
            <p className="text-xs text-stone-500">{isSaron ? 'Margin' : 'Interest Rate'}</p>
            <p className="mt-0.5 text-sm font-semibold text-stone-900">
              {isSaron ? `SARON + ${ratePercent}%` : `${ratePercent}%`}
            </p>
          </div>
          <div>
            <p className="text-xs text-stone-500">Monthly Interest</p>
            <p className="mt-0.5 text-sm font-semibold text-stone-900">
              {formatCurrency(tranche.monthlyInterest ?? 0)}
            </p>
          </div>
          {ltv !== null && (
            <div>
              <p className="text-xs text-stone-500">LTV</p>
              {total3aBalance > 0 && effectiveLtv !== null ? (
                <>
                  <p
                    className={cn(
                      'mt-0.5 text-sm font-semibold',
                      effectiveLtv > 80 ? 'text-rose-600' : effectiveLtv > 65 ? 'text-amber-600' : 'text-emerald-700',
                    )}
                  >
                    {effectiveLtv.toFixed(1)}%
                  </p>
                  <p className="text-[10px] text-stone-400">{ltv.toFixed(1)}% nominal</p>
                </>
              ) : (
                <p
                  className={cn(
                    'mt-0.5 text-sm font-semibold',
                    ltv > 80 ? 'text-rose-600' : ltv > 65 ? 'text-amber-600' : 'text-emerald-700',
                  )}
                >
                  {ltv.toFixed(1)}%
                </p>
              )}
            </div>
          )}
        </div>

        {tranche.fixedRateEndDate && (
          <div className="mt-3 flex items-center gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">
            <AlertCircle className="size-3.5" />
            Fixed rate expires {formatDate(tranche.fixedRateEndDate)}
          </div>
        )}

        {/* Linked Pillar 3a — Indirect Amortization */}
        {linked3aAccounts.length > 0 && (
          <>
            <Separator className="my-4" />
            <div className="flex items-center gap-1.5 mb-3">
              <PiggyBank className="size-3.5 text-amber-600" />
              <p className="text-xs font-medium text-stone-600">Indirect Amortization (Pillar 3a)</p>
            </div>
            <div className="flex flex-col gap-2">
              {linked3aAccounts.map((a) => (
                <div key={a.id} className="flex items-center justify-between text-xs">
                  <div>
                    <span className="font-medium text-stone-700">{a.provider}</span>
                    {a.accountNumber && (
                      <span className="ml-1.5 text-stone-400">({a.accountNumber})</span>
                    )}
                  </div>
                  <div className="text-right">
                    <span className="font-medium text-stone-900">{formatCurrency(a.currentBalance ?? 0)}</span>
                    {(a.ytdContribution ?? 0) > 0 && (
                      <span className="ml-2 text-stone-400">+{formatCurrency(a.ytdContribution ?? 0)} YTD</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-2 flex items-center justify-between rounded-lg bg-amber-50 px-3 py-2 text-xs">
              <span className="text-amber-700">Total 3a towards this tranche</span>
              <span className="font-semibold text-amber-800">{formatCurrency(total3aBalance)}</span>
            </div>
            {total3aYtd > 0 && (
              <p className="mt-1 text-[10px] text-stone-400">
                {formatCurrency(total3aYtd)} contributed YTD across {linked3aAccounts.length} account(s)
              </p>
            )}
          </>
        )}

        <div className="mt-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-stone-600">Amortization Log</p>
            <Button
              variant="ghost"
              size="xs"
              onClick={() => setShowAddPayment(true)}
            >
              <Plus className="size-3.5" />
              Add Payment
            </Button>
          </div>

          {amortLog.length === 0 ? (
            <p className="mt-3 text-xs text-stone-400">No payments logged yet.</p>
          ) : (
            <Table className="mt-3">
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs"><SortableHeader label="Date" sortKey="date" activeSortKey={amortSortKey} direction={amortSortDir} onToggle={toggleAmortSort} /></TableHead>
                  <TableHead className="text-xs text-right"><SortableHeader label="Amount" sortKey="amount" activeSortKey={amortSortKey} direction={amortSortDir} onToggle={toggleAmortSort} align="right" /></TableHead>
                  <TableHead className="text-xs"><SortableHeader label="Type" sortKey="type" activeSortKey={amortSortKey} direction={amortSortDir} onToggle={toggleAmortSort} /></TableHead>
                  <TableHead className="text-xs">Notes</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedAmort.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell className="text-xs text-stone-700">{formatDate(entry.date)}</TableCell>
                    <TableCell className="text-xs text-right font-medium text-stone-900">
                      {formatCurrency(entry.amount)}
                    </TableCell>
                    <TableCell className="text-xs capitalize text-stone-500">{entry.type}</TableCell>
                    <TableCell className="text-xs text-stone-400">{entry.notes ?? '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>

        <AddPaymentForm
          mortgageId={tranche.id}
          open={showAddPayment}
          onClose={() => setShowAddPayment(false)}
        />
      </CardContent>
    </Card>
  );
}

// ---- Projection Chart ----
function ProjectionChart() {
  const { data: projection = [], isLoading } = useProjection();

  if (isLoading) {
    return <Skeleton className="h-56 rounded-xl" />;
  }

  if (projection.length === 0) {
    return (
      <div className="flex h-40 items-center justify-center text-sm text-stone-400">
        No projection data available.
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={240}>
      <LineChart data={projection} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" vertical={false} />
        <XAxis
          dataKey="year"
          tick={{ fontSize: 11, fill: '#a8a29e' }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          tick={{ fontSize: 11, fill: '#a8a29e' }}
          axisLine={false}
          tickLine={false}
          tickFormatter={(v) =>
            new Intl.NumberFormat('de-CH', { notation: 'compact', maximumFractionDigits: 0 }).format(v)
          }
          width={60}
        />
        <Tooltip
          formatter={(v, name) => [
            name === 'ltv' ? `${Number(v).toFixed(1)}%` : formatCurrency(Number(v)),
            name === 'outstanding' ? 'Outstanding' : 'LTV',
          ]}
        />
        <Line
          type="monotone"
          dataKey="outstanding"
          stroke="#78716c"
          strokeWidth={2}
          dot={false}
          name="outstanding"
        />
        <Line
          type="monotone"
          dataKey="ltv"
          stroke="#a8a29e"
          strokeWidth={1.5}
          strokeDasharray="4 4"
          dot={false}
          name="ltv"
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

// ---- Main Page ----
export default function Mortgage() {
  const { data: tranches = [], isLoading } = useMortgage();
  const { data: pillar3aData } = usePillar3a();
  const [showSetup, setShowSetup] = useState(false);

  const propertyValue = tranches.find((t) => t.propertyValue)?.propertyValue ?? 0;
  const purchasePrice = tranches.find((t) => t.purchasePrice)?.purchasePrice ?? 0;
  const ownershipShare = tranches.find((t) => t.ownershipShare != null)?.ownershipShare ?? 1.0;
  const totalNominal = tranches.reduce((sum, t) => sum + t.principal, 0);
  const total3aOffset = (pillar3aData?.accounts ?? [])
    .filter((a) => a.linkedToMortgage)
    .reduce((s, a) => s + (a.currentBalance ?? 0), 0);
  const totalOutstanding = totalNominal - total3aOffset;
  const ltv = propertyValue > 0 ? (totalNominal / propertyValue) * 100 : null;
  const effectiveLtv = propertyValue > 0 ? (totalOutstanding / propertyValue) * 100 : null;
  const twoThirdsTarget = propertyValue * 2 / 3;
  const mustAmortize = Math.max(0, totalOutstanding - twoThirdsTarget);
  const yourEquity = (propertyValue - totalOutstanding) * ownershipShare;
  const equityContributed = purchasePrice > 0
    ? (purchasePrice - totalNominal) * ownershipShare
    : (propertyValue - totalNominal) * ownershipShare;
  const unrealizedGain = purchasePrice > 0
    ? (propertyValue - purchasePrice) * ownershipShare
    : 0;
  const totalMonthlyInterest = tranches.reduce((s, t) => s + (t.monthlyInterest ?? 0), 0);

  const hasData = tranches.length > 0;

  return (
    <PageLayout
      title="Mortgage"
      description="Track your Swiss mortgage, LTV, and amortization"
      actions={
        <Button onClick={() => setShowSetup(true)}>
          <Plus className="size-4" />
          Add Tranche
        </Button>
      }
    >
      <div className="flex flex-col gap-6">
        {isLoading ? (
          <Skeleton className="h-48 rounded-xl" />
        ) : !hasData && !showSetup ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center p-16 text-center">
              <p className="text-stone-600 font-medium">No mortgage configured</p>
              <p className="mt-1 text-sm text-stone-400">
                Add your mortgage tranche to start tracking LTV and interest.
              </p>
              <Button
                onClick={() => setShowSetup(true)}
                className="mt-6"
              >
                Set Up Mortgage
              </Button>
            </CardContent>
          </Card>
        ) : null}

        {showSetup && (
          <MortgageSetupForm
            onCreated={() => setShowSetup(false)}
          />
        )}

        {hasData && (
          <>
            {/* Property & Ownership */}
            <Card>
              <CardContent className="p-6">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wider text-stone-400">Property</p>
                    <p className="mt-1 text-lg font-semibold text-stone-900">
                      {tranches[0]?.propertyName ?? 'Property'}
                    </p>
                  </div>
                  <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-medium text-stone-600">
                    {(ownershipShare * 100).toFixed(0)}% ownership
                  </span>
                </div>
                <Separator className="my-4" />
                <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
                  <div>
                    <p className="text-xs text-stone-500">Market Value</p>
                    <p className="mt-0.5 text-lg font-semibold text-stone-900">{formatCurrency(propertyValue)}</p>
                    {purchasePrice > 0 && purchasePrice !== propertyValue && (
                      <p className="text-xs text-stone-400">Purchased at {formatCurrency(purchasePrice)}</p>
                    )}
                  </div>
                  <div>
                    <p className="text-xs text-stone-500">Effective Outstanding</p>
                    <p className="mt-0.5 text-lg font-semibold text-stone-900">{formatCurrency(totalOutstanding)}</p>
                    {total3aOffset > 0 && (
                      <p className="text-xs text-stone-400">{formatCurrency(totalNominal)} — {formatCurrency(total3aOffset)} 3a</p>
                    )}
                  </div>
                  <div>
                    <p className="text-xs text-stone-500">Equity Contributed ({(ownershipShare * 100).toFixed(0)}%)</p>
                    <p className="mt-0.5 text-lg font-semibold text-stone-900">{formatCurrency(equityContributed)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-stone-500">Monthly Interest</p>
                    <p className="mt-0.5 text-lg font-semibold text-stone-900">{formatCurrency(totalMonthlyInterest)}</p>
                    <p className="text-xs text-stone-400">~{formatCurrency(totalMonthlyInterest * 3)}/quarter</p>
                  </div>
                </div>
                {unrealizedGain !== 0 && (
                  <>
                    <Separator className="my-4" />
                    <div className="grid grid-cols-2 gap-6 sm:grid-cols-3">
                      <div>
                        <p className="text-xs text-stone-500">Total Equity ({(ownershipShare * 100).toFixed(0)}%)</p>
                        <p className="mt-0.5 text-lg font-semibold text-emerald-700">{formatCurrency(yourEquity)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-stone-500">Unrealized Gain ({(ownershipShare * 100).toFixed(0)}%)</p>
                        <p className={cn(
                          'mt-0.5 text-lg font-semibold',
                          unrealizedGain > 0 ? 'text-emerald-600' : 'text-rose-600',
                        )}>
                          {unrealizedGain > 0 ? '+' : ''}{formatCurrency(unrealizedGain)}
                        </p>
                        <p className="text-xs text-stone-400">
                          Property: {formatCurrency(purchasePrice)} → {formatCurrency(propertyValue)}
                        </p>
                      </div>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>

            {/* Amortization Target — Swiss Law: must reduce to 2/3 LTV */}
            {ltv !== null && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-sm font-semibold uppercase tracking-wider text-stone-400">
                    Amortization Target
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="mb-4 text-xs text-stone-500">
                    Swiss law requires amortization to 2/3 of property value within 15 years.
                  </p>
                  <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
                    <div>
                      <p className="text-xs text-stone-500">Effective LTV</p>
                      <p
                        className={cn(
                          'mt-0.5 text-2xl font-bold',
                          (effectiveLtv ?? ltv) > 80 ? 'text-rose-600' : (effectiveLtv ?? ltv) > 66.67 ? 'text-amber-600' : 'text-emerald-700',
                        )}
                      >
                        {(effectiveLtv ?? ltv).toFixed(1)}%
                      </p>
                      {total3aOffset > 0 && (
                        <p className="text-xs text-stone-400">{ltv.toFixed(1)}% nominal</p>
                      )}
                    </div>
                    <div>
                      <p className="text-xs text-stone-500">Target (2/3)</p>
                      <p className="mt-0.5 text-2xl font-bold text-stone-900">66.7%</p>
                      <p className="text-xs text-stone-400">{formatCurrency(twoThirdsTarget)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-stone-500">Still to Amortize</p>
                      <p className={cn(
                        'mt-0.5 text-2xl font-bold',
                        mustAmortize > 0 ? 'text-amber-600' : 'text-emerald-700',
                      )}>
                        {mustAmortize > 0 ? formatCurrency(mustAmortize) : 'Done'}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-stone-500">Deadline</p>
                      <p className="mt-0.5 text-lg font-semibold text-stone-900">
                        {tranches[0]?.startDate
                          ? new Date(
                              new Date(tranches[0].startDate).getFullYear() + 15,
                              new Date(tranches[0].startDate).getMonth(),
                              new Date(tranches[0].startDate).getDate(),
                            ).toLocaleDateString('de-CH')
                          : '—'}
                      </p>
                      <p className="text-xs text-stone-400">15 years from start</p>
                    </div>
                  </div>
                  {/* LTV bar — shows effective LTV with 2/3 target marker */}
                  {(effectiveLtv ?? ltv) > 0 && (
                    <div className="mt-5">
                      <div className="flex items-center justify-between text-xs text-stone-500 mb-1.5">
                        <span>Effective LTV</span>
                        <span>{(effectiveLtv ?? ltv).toFixed(1)}% → 66.7% target</span>
                      </div>
                      <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-stone-100">
                        {/* Nominal LTV ghost bar */}
                        {total3aOffset > 0 && (
                          <div
                            className="absolute h-full rounded-full bg-stone-200"
                            style={{ width: `${Math.min(ltv, 100)}%` }}
                          />
                        )}
                        {/* Effective LTV bar */}
                        <div
                          className={cn(
                            'relative h-full rounded-full transition-all',
                            (effectiveLtv ?? ltv) > 80 ? 'bg-rose-400' : (effectiveLtv ?? ltv) > 66.67 ? 'bg-amber-400' : 'bg-emerald-400',
                          )}
                          style={{ width: `${Math.min(effectiveLtv ?? ltv, 100)}%` }}
                        />
                        {/* 2/3 target marker */}
                        <div
                          className="absolute top-0 h-full w-0.5 bg-stone-900"
                          style={{ left: '66.67%' }}
                          title="2/3 LTV target"
                        />
                      </div>
                      {total3aOffset > 0 && (
                        <p className="mt-1 text-[10px] text-stone-400">
                          Light bar = nominal ({ltv.toFixed(1)}%), solid bar = after 3a offset
                        </p>
                      )}
                    </div>
                  )}
                  {mustAmortize <= 0 && (
                    <div className="mt-4 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
                      Your mortgage is already at or below the 2/3 LTV target. No mandatory amortization required.
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {/* Tranche cards */}
            <div className="grid gap-6 lg:grid-cols-2">
              {tranches.map((tranche) => (
                <TrancheCard
                  key={tranche.id}
                  tranche={tranche}
                  propertyValue={propertyValue}
                />
              ))}
            </div>

            {/* Projection */}
            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-semibold uppercase tracking-wider text-stone-400">
                  Payoff Projection
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="mb-4 text-xs text-stone-500">
                  Projection based on linked Pillar 3a accounts (CHF 7,258/year per account, indirect amortization).
                  Link 3a accounts on the Pillar 3a page.
                </p>
                <ProjectionChart />
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </PageLayout>
  );
}
