import { Repeat, Loader2 } from 'lucide-react';
import { useSubscriptionStats, useDetectSubscriptions } from '@/hooks/useSubscriptions';
import { StatCards } from '@/components/subscriptions/StatCards';
import { SpendingBar } from '@/components/subscriptions/SpendingBar';
import { MonthlyCostChart } from '@/components/subscriptions/MonthlyCostChart';
import { CategoryBreakdownSection } from '@/components/subscriptions/CategoryBreakdownSection';
import { OverlapCalculator } from '@/components/subscriptions/OverlapCalculator';
import { PriceIncreasesSection } from '@/components/subscriptions/PriceIncreasesSection';
import { AnnualSavingsSection } from '@/components/subscriptions/AnnualSavingsSection';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

export default function Subscriptions() {
  const { data: stats, isLoading: statsLoading } = useSubscriptionStats();
  const detect = useDetectSubscriptions();

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight text-stone-800">Subscriptions</h1>
        <Button
          variant="sage"
          onClick={() => detect.mutate()}
          disabled={detect.isPending}
        >
          {detect.isPending ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Repeat className="size-4" />
          )}
          Detect Subscriptions
        </Button>
      </div>

      {detect.isSuccess && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Found {detect.data.detected} new subscription{detect.data.detected !== 1 ? 's' : ''}, updated{' '}
          {detect.data.updated}.
        </div>
      )}

      {/* Stat Cards */}
      <StatCards stats={stats} isLoading={statsLoading} />

      {/* Spending bar */}
      <SpendingBar stats={stats} />

      {/* Row: Chart + Category Breakdown */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardContent className="p-6">
            <MonthlyCostChart />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6">
            <CategoryBreakdownSection />
          </CardContent>
        </Card>
      </div>

      {/* Row: Overlap Calculator + Price Increases */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardContent className="p-6">
            <OverlapCalculator />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6">
            <PriceIncreasesSection />
          </CardContent>
        </Card>
      </div>

      {/* Annual Savings */}
      <Card>
        <CardContent className="p-6">
          <AnnualSavingsSection />
        </CardContent>
      </Card>
    </div>
  );
}
