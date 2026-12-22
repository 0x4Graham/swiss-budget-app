import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import type { SubscriptionStats } from '@/api/subscriptions';

interface Props {
  stats: SubscriptionStats | undefined;
}

export function SpendingBar({ stats }: Props) {
  if (!stats || stats.totalMonthlySpending === 0) return null;

  const percent = Math.min(stats.subscriptionPercentOfSpending, 100);

  return (
    <Card className="px-5 py-4">
      <CardContent className="p-0">
        <div className="flex items-center justify-between text-sm">
          <span className="font-medium text-stone-600">Subscriptions as % of monthly spending</span>
          <span className="font-semibold text-stone-800">{percent.toFixed(1)}%</span>
        </div>
        <Progress value={percent} className="mt-2 h-2.5" />
      </CardContent>
    </Card>
  );
}
