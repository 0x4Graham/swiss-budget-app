import { useCallback, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { TrendingUp, AlertTriangle, Info, Sparkles, RefreshCw, Shield } from 'lucide-react';
import { AI_TIMEOUT_MS, api } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/utils/cn';

interface HealthInsight {
  severity: 'warning' | 'positive' | 'info';
  title: string;
  description: string;
}

const SEVERITY_CONFIG = {
  warning: {
    icon: AlertTriangle,
    bg: 'bg-amber-50/90',
    border: 'border-amber-200/70',
    badgeClass: 'border-amber-300/70 bg-amber-100/80 text-amber-900',
    iconWrapClass: 'bg-amber-100 text-amber-700',
    titleColor: 'text-amber-950',
    label: 'Needs attention',
  },
  positive: {
    icon: TrendingUp,
    bg: 'bg-emerald-50/90',
    border: 'border-emerald-200/70',
    badgeClass: 'border-emerald-300/70 bg-emerald-100/80 text-emerald-900',
    iconWrapClass: 'bg-emerald-100 text-emerald-700',
    titleColor: 'text-emerald-950',
    label: 'Looking good',
  },
  info: {
    icon: Info,
    bg: 'bg-sky-50/90',
    border: 'border-sky-200/70',
    badgeClass: 'border-sky-300/70 bg-sky-100/80 text-sky-900',
    iconWrapClass: 'bg-sky-100 text-sky-700',
    titleColor: 'text-sky-950',
    label: 'Worth noting',
  },
};

function HealthCard({ insight }: { insight: HealthInsight }) {
  const config = SEVERITY_CONFIG[insight.severity];
  const Icon = config.icon;

  return (
    <article
      className={cn(
        'flex flex-col gap-3 rounded-[1.35rem] border p-4 shadow-sm',
        config.bg,
        config.border,
      )}
    >
      <div className="flex items-center gap-3">
        <div className={cn('flex size-9 shrink-0 items-center justify-center rounded-xl', config.iconWrapClass)}>
          <Icon className="size-4" />
        </div>
        <Badge variant="outline" className={cn('border', config.badgeClass)}>
          {config.label}
        </Badge>
      </div>
      <div className="space-y-1.5">
        <h3 className={cn('text-sm font-medium tracking-tight', config.titleColor)}>
          {insight.title}
        </h3>
        <p className="text-[13px] leading-5 text-stone-600">
          {insight.description}
        </p>
      </div>
    </article>
  );
}

export function NetWorthHealth() {
  const queryClient = useQueryClient();
  const refreshRef = useRef(false);

  const { data: insights, isLoading, isFetching } = useQuery({
    queryKey: ['networth-health'],
    queryFn: async () => {
      const shouldRefresh = refreshRef.current;
      refreshRef.current = false;
      const params: Record<string, string> = {};
      if (shouldRefresh) params.refresh = 'true';
      const res = await api.get<{ success: boolean; data: HealthInsight[] }>(
        '/networth/health',
        { params, timeout: AI_TIMEOUT_MS },
      );
      return res.data.data;
    },
    staleTime: Infinity,
  });

  const refresh = useCallback(() => {
    refreshRef.current = true;
    queryClient.invalidateQueries({ queryKey: ['networth-health'] });
  }, [queryClient]);

  const isRefreshing = isFetching && !isLoading;
  const counts = (insights ?? []).reduce(
    (acc, i) => { acc[i.severity] += 1; return acc; },
    { warning: 0, info: 0, positive: 0 },
  );

  return (
    <Card className="border-stone-200/70 bg-white/90">
      <CardHeader className="gap-3">
        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div className="space-y-2">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.18em] text-stone-500">
              <Shield className="size-4 text-emerald-500" />
              Financial Health
              {isRefreshing && (
                <span className="ml-1 text-[10px] font-normal normal-case tracking-normal text-amber-500 animate-pulse">
                  refreshing...
                </span>
              )}
            </CardTitle>
            <CardDescription className="max-w-2xl text-sm leading-6 text-stone-600">
              AI-powered assessment of your overall net worth health and asset allocation.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!isLoading && insights && insights.length > 0 && (
              <>
                {counts.warning > 0 && (
                  <Badge variant="outline" className={cn('border', SEVERITY_CONFIG.warning.badgeClass)}>
                    {counts.warning} attention
                  </Badge>
                )}
                {counts.info > 0 && (
                  <Badge variant="outline" className={cn('border', SEVERITY_CONFIG.info.badgeClass)}>
                    {counts.info} note
                  </Badge>
                )}
                {counts.positive > 0 && (
                  <Badge variant="outline" className={cn('border', SEVERITY_CONFIG.positive.badgeClass)}>
                    {counts.positive} healthy
                  </Badge>
                )}
              </>
            )}
            {!isLoading && (
              <Button
                variant="outline"
                size="sm"
                onClick={refresh}
                disabled={isFetching}
                className="gap-1.5 text-xs"
              >
                <RefreshCw className={cn('size-3', isFetching && 'animate-spin')} />
                Refresh
              </Button>
            )}
          </div>
        </div>
        <Separator className="bg-stone-200/80" />
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex flex-col items-center justify-center gap-4 py-12">
            <div className="relative">
              <div className="flex size-14 items-center justify-center rounded-2xl bg-emerald-100/80">
                <Sparkles className="size-6 text-emerald-600 animate-pulse" />
              </div>
              <div className="absolute -inset-2 animate-spin rounded-full border-2 border-transparent border-t-emerald-400" style={{ animationDuration: '1.5s' }} />
            </div>
            <div className="text-center">
              <p className="text-sm font-medium text-stone-700">Analyzing financial health</p>
              <p className="mt-1 text-xs text-stone-400">Reviewing your assets and allocation...</p>
            </div>
          </div>
        ) : (
          <div className={cn('grid gap-3 md:grid-cols-2', isRefreshing && 'opacity-50 transition-opacity')}>
            {(insights ?? []).map((insight, i) => (
              <HealthCard key={i} insight={insight} />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
