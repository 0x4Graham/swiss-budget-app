import { toLocalIsoDate } from '@/utils/formatDate';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  Camera,
  ChartPie,
  CreditCard,
  Landmark,
  LineChart,
  PiggyBank,
  ShieldCheck,
  Sparkles,
  WalletCards,
} from 'lucide-react';
import { PageLayout } from '@/components/layout/PageLayout';
import { AssetBreakdown } from '@/components/networth/AssetBreakdown';
import { NetWorthHealth } from '@/components/networth/NetWorthHealth';
import { NetWorthProjection } from '@/components/networth/NetWorthProjection';
import { NetWorthTrend } from '@/components/charts/NetWorthTrend';
import { PeriodSnapshots } from '@/components/dashboard/PeriodSnapshots';
import { useMonthlyTrend } from '@/hooks/useMonthly';
import { useMortgage } from '@/hooks/useMortgage';
import {
  useNetWorth,
  useNetWorthAttribution,
  useNetWorthHistory,
  useTakeSnapshot,
} from '@/hooks/useNetWorth';
import type { MonthlySummary } from '@/api/monthly';
import type { NetWorthSummary } from '@/api/networth';
import { formatCurrency, formatPercent } from '@/utils/formatCurrency';
import { cn } from '@/utils/cn';
import { buildAttentionItems, findLatestUsableMonth, hasMonthlyActivity, type AttentionItem } from '@/components/dashboard/dashboardModel';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';

interface MetricTileProps {
  label: string;
  value: string;
  detail?: string;
  icon: typeof WalletCards;
  tone?: 'neutral' | 'positive' | 'warning' | 'negative' | 'dark';
}

const toneClasses = {
  neutral: 'border-stone-200/80 bg-white/76 text-stone-900',
  positive: 'border-emerald-200/80 bg-emerald-50/80 text-emerald-950',
  warning: 'border-amber-200/80 bg-amber-50/85 text-amber-950',
  negative: 'border-rose-200/80 bg-rose-50/85 text-rose-950',
  dark: 'border-stone-800 bg-stone-950 text-stone-50',
};

const clampPercent = (value: number) => Math.min(Math.max(value, 0), 100);

function monthLabel(year: number, month: number) {
  return new Intl.DateTimeFormat('en-GB', {
    month: 'long',
    year: 'numeric',
  }).format(new Date(year, month - 1, 1));
}

function compactMonthLabel(year: number, month: number) {
  return new Intl.DateTimeFormat('en-GB', {
    month: 'short',
    year: 'numeric',
  }).format(new Date(year, month - 1, 1));
}

function MetricTile({
  label,
  value,
  detail,
  icon: Icon,
  tone = 'neutral',
}: MetricTileProps) {
  return (
    <div className={cn('rounded-lg border p-4', toneClasses[tone])}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] opacity-62">
            {label}
          </p>
          <p className="mt-2 truncate text-lg font-semibold tabular-nums">{value}</p>
        </div>
        <Icon className="size-4 shrink-0 opacity-60" />
      </div>
      {detail && <p className="mt-2 text-xs leading-5 opacity-68">{detail}</p>}
    </div>
  );
}

function SectionCard({
  title,
  icon: Icon,
  children,
  action,
  className,
}: {
  title: string;
  icon: typeof WalletCards;
  children: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn('rounded-lg border-stone-200/70 bg-white/82 shadow-sm', className)}>
      <CardHeader className="flex flex-row items-center justify-between gap-3 px-5 pt-5">
        <CardTitle className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">
          <Icon className="size-4 text-sage-600" />
          {title}
        </CardTitle>
        {action}
      </CardHeader>
      <CardContent className="px-5 pb-5">{children}</CardContent>
    </Card>
  );
}

function NetWorthCockpit({
  summary,
  history,
  isLoading,
}: {
  summary: NetWorthSummary | undefined;
  history: Array<{ date: string; netWorth: number | null }>;
  isLoading: boolean;
}) {
  // Newest first. Today's snapshot, if there is one, is not a comparison.
  const today = toLocalIsoDate();
  const previous = history.find((s) => s.date.slice(0, 10) < today)?.netWorth ?? null;
  const current = summary?.netWorth ?? 0;
  const change = previous !== null ? current - previous : null;
  const changePct = previous ? (change! / Math.abs(previous)) * 100 : null;
  const isPositive = (change ?? 0) >= 0;
  const liabilityRatio =
    summary && summary.totalAssets > 0
      ? clampPercent((summary.totalLiabilities / summary.totalAssets) * 100)
      : 0;

  return (
    <Card className="rounded-lg border-stone-950 bg-stone-950 text-stone-50 shadow-[0_26px_70px_rgba(33,27,23,0.20)]">
      <CardContent className="p-5 sm:p-6">
        <div className="flex flex-col gap-8 lg:min-h-[25rem] lg:justify-between">
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Badge variant="outline" className="border-white/15 bg-white/8 text-stone-200">
                Household wealth
              </Badge>
              {changePct !== null && (
                <Badge
                  variant="outline"
                  className={cn(
                    'border-white/15 bg-white/8',
                    isPositive ? 'text-emerald-100' : 'text-rose-100',
                  )}
                >
                  {isPositive ? (
                    <ArrowUpRight data-icon="inline-start" />
                  ) : (
                    <ArrowDownRight data-icon="inline-start" />
                  )}
                  {formatPercent(changePct)} since last snapshot
                </Badge>
              )}
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-stone-400">
                Total net worth
              </p>
              {isLoading ? (
                <Skeleton className="mt-4 h-14 w-72 bg-white/12" />
              ) : (
                <h2 className="mt-4 font-[var(--font-display)] text-5xl leading-none tracking-normal text-white sm:text-6xl">
                  {formatCurrency(current)}
                </h2>
              )}
              <p className="mt-4 max-w-2xl text-sm leading-6 text-stone-300">
                Assets, liabilities, property equity, investments, and cash in one
                snapshot-led view.
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <MetricTile
              label="Total assets"
              value={formatCurrency(summary?.totalAssets ?? 0)}
              icon={WalletCards}
              tone="dark"
            />
            <MetricTile
              label="Liabilities"
              value={formatCurrency(summary?.totalLiabilities ?? 0)}
              detail={`${liabilityRatio.toFixed(1)}% of assets`}
              icon={CreditCard}
              tone="dark"
            />
            <MetricTile
              label="Property equity"
              value={formatCurrency(summary?.propertyEquity ?? 0)}
              icon={Landmark}
              tone="dark"
            />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function MonthlyPulse({
  monthly,
  monthlyInterestTotal,
  ltv,
  periodLabel,
  isCurrentPeriod,
  currentPeriodHasData,
}: {
  monthly: MonthlySummary | null | undefined;
  monthlyInterestTotal: number;
  ltv: number | null;
  periodLabel: string;
  isCurrentPeriod: boolean;
  currentPeriodHasData: boolean;
}) {
  const income = monthly?.totalIncome ?? 0;
  const spending = monthly?.totalSpending ?? 0;
  const saved = monthly?.totalSaved ?? 0;
  const savingsRate = monthly?.savingsRate ?? 0;
  const spendRatio = income > 0 ? clampPercent((spending / income) * 100) : 0;
  const dataStatus = isCurrentPeriod
    ? currentPeriodHasData
      ? 'Current month has imported activity'
      : 'Current month has no imported activity yet'
    : 'Last complete month — the current one is still filling in';

  return (
    <Card className="rounded-lg border-stone-200/70 bg-white/88 shadow-sm">
      <CardContent className="flex h-full flex-col gap-6 p-5 sm:p-6">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">
              {isCurrentPeriod ? 'Month to date' : 'Last full month'}
            </p>
            <Badge variant={isCurrentPeriod ? 'outline' : 'secondary'}>
              {periodLabel}
            </Badge>
          </div>
          <div className="mt-3 flex items-end justify-between gap-4">
            <div>
              <p className={cn('text-3xl font-semibold tabular-nums', saved >= 0 ? 'text-emerald-700' : 'text-rose-700')}>
                {formatCurrency(saved)}
              </p>
              <p className="mt-1 text-sm text-stone-500">{dataStatus}</p>
            </div>
            <Badge variant={savingsRate >= 20 ? 'default' : 'outline'}>
              {savingsRate.toFixed(1)}%
            </Badge>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3 text-xs text-stone-500">
            <span>Spending versus income</span>
            <span>{spendRatio.toFixed(0)}%</span>
          </div>
          <Progress value={spendRatio} className="h-2 bg-stone-100" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <MetricTile
            label="Income"
            value={formatCurrency(income)}
            icon={ArrowUpRight}
            tone="positive"
          />
          <MetricTile
            label="Spending"
            value={formatCurrency(spending)}
            icon={ArrowDownRight}
            tone={spending > income && income > 0 ? 'negative' : 'neutral'}
          />
        </div>

        <div className="mt-auto grid grid-cols-2 gap-3 border-t border-stone-200/70 pt-4">
          <MetricTile
            label="Mortgage interest"
            value={formatCurrency(monthlyInterestTotal)}
            detail={`~${formatCurrency(monthlyInterestTotal * 3)}/quarter`}
            icon={Banknote}
          />
          <MetricTile
            label="Loan-to-value"
            value={ltv !== null ? `${ltv.toFixed(1)}%` : 'n/a'}
            icon={ShieldCheck}
            tone={ltv !== null && ltv > 80 ? 'negative' : ltv !== null && ltv > 65 ? 'warning' : 'positive'}
          />
        </div>
      </CardContent>
    </Card>
  );
}

function AttentionPanel({ items }: { items: AttentionItem[] }) {
  return (
    <SectionCard title="Attention" icon={Sparkles} className="h-full">
      <div className="flex flex-col gap-3">
        {items.map((item) => (
          <div key={item.title} className={cn('rounded-lg border p-4', toneClasses[item.tone])}>
            <div className="flex items-start gap-3">
              {item.tone === 'warning' || item.tone === 'negative' ? (
                <AlertTriangle className="mt-0.5 size-4 shrink-0 opacity-65" />
              ) : (
                <ShieldCheck className="mt-0.5 size-4 shrink-0 opacity-65" />
              )}
              <div className="min-w-0">
                <p className="text-sm font-semibold">{item.title}</p>
                <p className="mt-1 text-xs leading-5 opacity-70">{item.detail}</p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </SectionCard>
  );
}

export default function Dashboard() {
  const { data: netWorth, isLoading: nwLoading } = useNetWorth();
  const { data: history = [] } = useNetWorthHistory();
  const { data: attribution } = useNetWorthAttribution();
  const { data: tranches = [] } = useMortgage();
  const { data: monthlyTrend = [] } = useMonthlyTrend(18);
  const takeSnapshot = useTakeSnapshot();
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const currentPeriod =
    monthlyTrend.find((m) => m.year === currentYear && m.month === currentMonth) ??
    null;
  const monthly = findLatestUsableMonth(monthlyTrend, now);
  const currentPeriodHasData = hasMonthlyActivity(currentPeriod);
  const latestPeriodLabel = monthly
    ? compactMonthLabel(monthly.year, monthly.month)
    : compactMonthLabel(currentYear, currentMonth);
  const latestPeriodLongLabel = monthly
    ? monthLabel(monthly.year, monthly.month)
    : monthLabel(currentYear, currentMonth);
  const isCurrentPeriod =
    monthly?.year === currentYear && monthly?.month === currentMonth;

  const totalOutstanding = tranches.reduce((sum, t) => sum + t.principal, 0);
  const propertyValue = tranches.find((t) => t.propertyValue)?.propertyValue ?? 0;
  const ownershipShare =
    tranches.find((t) => t.ownershipShare != null)?.ownershipShare ?? 1.0;
  const ltv = propertyValue > 0 ? (totalOutstanding / propertyValue) * 100 : null;
  const monthlyInterestTotal = tranches.reduce(
    (sum, t) => sum + (t.monthlyInterest ?? 0),
    0,
  );
  const attentionItems = buildAttentionItems({
    netWorth,
    monthly,
    ltv,
    snapshotCount: history.length,
    latestPeriodLabel: latestPeriodLongLabel,
    currentPeriodHasData,
  });

  const assetTiles = netWorth
    ? [
        { label: 'Bank accounts', value: netWorth.bankAccountsChf, icon: WalletCards },
        { label: 'Investments', value: netWorth.investmentsChf, icon: LineChart },
        { label: 'Crypto', value: netWorth.cryptoChf, icon: ChartPie },
        { label: 'Pillar 3a', value: netWorth.pillar3aChf, icon: PiggyBank },
        {
          label: 'Property equity',
          value: netWorth.propertyEquity,
          icon: Landmark,
          detail: `${(netWorth.ownershipShare * 100).toFixed(0)}% of ${formatCurrency(netWorth.propertyValueTotal)}`,
        },
      ]
    : [];

  return (
    <PageLayout
      title="Financial cockpit"
      eyebrow="Household overview"
      description="A cleaner view of wealth, cash flow, leverage, and the signals that need your attention."
      actions={
        <Button
          variant="default"
          onClick={() => takeSnapshot.mutate()}
          disabled={takeSnapshot.isPending}
          className="shadow-lg shadow-stone-900/10"
        >
          <Camera data-icon="inline-start" />
          {takeSnapshot.isPending ? 'Saving...' : 'Take snapshot'}
        </Button>
      }
    >
      <div className="flex flex-col gap-6">
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.45fr)_minmax(22rem,0.85fr)]">
          <NetWorthCockpit
            summary={netWorth}
            history={history}
            isLoading={nwLoading}
          />
          <MonthlyPulse
            monthly={monthly}
            monthlyInterestTotal={monthlyInterestTotal}
            ltv={ltv}
            periodLabel={latestPeriodLabel}
            isCurrentPeriod={isCurrentPeriod}
            currentPeriodHasData={currentPeriodHasData}
          />
        </div>

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="flex flex-col gap-6">
            {netWorth && (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                {assetTiles.map((asset) => (
                  <MetricTile
                    key={asset.label}
                    label={asset.label}
                    value={formatCurrency(asset.value)}
                    detail={asset.detail}
                    icon={asset.icon}
                  />
                ))}
              </div>
            )}

            <div className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(18rem,0.85fr)]">
              <SectionCard title="Net worth trend" icon={LineChart}>
                <NetWorthTrend snapshots={history} />
              </SectionCard>

              {netWorth ? (
                <SectionCard title="Asset allocation" icon={ChartPie}>
                  <AssetBreakdown summary={netWorth} />
                </SectionCard>
              ) : (
                <SectionCard title="Asset allocation" icon={ChartPie}>
                  <div className="flex h-48 items-center justify-center text-sm text-stone-400">
                    Asset allocation will appear once net worth data is available.
                  </div>
                </SectionCard>
              )}
            </div>
          </div>

          <AttentionPanel items={attentionItems} />
        </div>

        <PeriodSnapshots />

        {attribution && attribution.components.length > 0 && (
          <SectionCard
            title="Net worth movement"
            icon={ArrowUpRight}
            action={
              <Badge variant={attribution.totalChange >= 0 ? 'default' : 'destructive'}>
                {formatCurrency(attribution.totalChange)}
              </Badge>
            }
          >
            <div className="grid gap-3 md:grid-cols-3">
              {attribution.components.slice(0, 6).map((item) => (
                <MetricTile
                  key={item.key}
                  label={item.label}
                  value={formatCurrency(item.change)}
                  icon={item.change >= 0 ? ArrowUpRight : ArrowDownRight}
                  tone={item.change >= 0 ? 'positive' : 'negative'}
                />
              ))}
            </div>
          </SectionCard>
        )}

        {tranches.length > 0 && (
          <SectionCard title="Mortgage position" icon={Landmark}>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <MetricTile
                label="Outstanding"
                value={formatCurrency(totalOutstanding)}
                detail={
                  ownershipShare < 1
                    ? `Your share: ${formatCurrency(totalOutstanding * ownershipShare)}`
                    : undefined
                }
                icon={CreditCard}
              />
              <MetricTile
                label="Loan-to-value"
                value={ltv !== null ? `${ltv.toFixed(1)}%` : 'n/a'}
                icon={ShieldCheck}
                tone={ltv !== null && ltv > 80 ? 'negative' : ltv !== null && ltv > 65 ? 'warning' : 'positive'}
              />
              <MetricTile
                label="Monthly interest"
                value={formatCurrency(monthlyInterestTotal)}
                detail={`~${formatCurrency(monthlyInterestTotal * 3)}/quarter`}
                icon={Banknote}
              />
              <MetricTile
                label="Your equity"
                value={formatCurrency((propertyValue - totalOutstanding) * ownershipShare)}
                icon={Landmark}
                tone="positive"
              />
            </div>
          </SectionCard>
        )}

        <NetWorthHealth />

        <SectionCard title="Net worth projection" icon={LineChart}>
          <NetWorthProjection />
        </SectionCard>
      </div>
    </PageLayout>
  );
}
