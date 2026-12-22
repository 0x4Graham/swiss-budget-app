import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { PageLayout } from '@/components/layout/PageLayout';
import { MonthlySummaryCards } from '@/components/analytics/MonthlySummaryCards.js';
import { SpendingByCategorySection } from '@/components/analytics/SpendingByCategorySection.js';
import { MerchantLookupSection } from '@/components/analytics/MerchantLookupSection.js';
import { TopMerchantsSection } from '@/components/analytics/TopMerchantsSection.js';
import { CurrencyBreakdownSection } from '@/components/analytics/CurrencyBreakdownSection.js';
import { FxImpactSection } from '@/components/analytics/FxImpactSection.js';
import { BudgetTracker } from '@/components/analytics/BudgetTracker.js';
import { CategoryTrendsSection } from '@/components/analytics/CategoryTrendsSection.js';
import { SpendingHeatmap } from '@/components/analytics/SpendingHeatmap.js';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useDateContext, PERIODS, type Period } from '@/contexts/DateContext';

export default function Analytics() {
  const {
    year, month, period, setPeriod,
    goBack, goForward, isCurrentMonth,
    dateFrom, dateTo, label,
  } = useDateContext();
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const navigate = useNavigate();

  function handleDrillThrough(category: string) {
    const params = new URLSearchParams();
    params.set('dateFrom', dateFrom);
    params.set('dateTo', dateTo);
    params.set('category', category);
    navigate(`/transactions?${params.toString()}`);
  }

  return (
    <PageLayout
      title="Analytics"
      eyebrow="Pattern analysis"
      description="See where money moves, which categories dominate, and how your spending mix shifts over time."
      actions={
        <>
          <ToggleGroup
            type="single"
            value={period}
            onValueChange={(v) => { if (v) setPeriod(v as Period); }}
            className="rounded-full border border-white/80 bg-white/80 p-1 shadow-sm"
          >
            {PERIODS.map((p) => (
              <ToggleGroupItem
                key={p.key}
                value={p.key}
                className="rounded-full px-3 py-1 text-xs font-medium"
              >
                {p.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>

          {period === '1M' ? (
            <div className="flex items-center gap-1 rounded-full border border-white/80 bg-white/80 p-1 shadow-sm">
              <Button variant="ghost" size="icon-sm" onClick={goBack}>
                <ChevronLeft className="size-4" />
              </Button>
              <span className="min-w-[130px] px-2 text-center text-sm font-semibold text-stone-800">
                {label}
              </span>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={goForward}
                disabled={isCurrentMonth}
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
          ) : (
            <div className="rounded-full border border-white/80 bg-white/80 px-4 py-2 text-sm font-semibold text-stone-800 shadow-sm">
              {label}
            </div>
          )}
        </>
      }
    >

      {/* KPI Summary Cards */}
      <MonthlySummaryCards dateFrom={dateFrom} dateTo={dateTo} />

      <Card>
        <CardContent className="p-6">
          <MerchantLookupSection dateFrom={dateFrom} dateTo={dateTo} />
        </CardContent>
      </Card>

      {/* Row 2: Spending by Category + Top Merchants */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardContent className="p-6">
            <SpendingByCategorySection
              dateFrom={dateFrom}
              dateTo={dateTo}
              onCategorySelect={setSelectedCategory}
              onDrillThrough={handleDrillThrough}
            />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6">
            <TopMerchantsSection dateFrom={dateFrom} dateTo={dateTo} category={selectedCategory} />
          </CardContent>
        </Card>
      </div>

      {/* Row 3: Currency Breakdown + Budget Tracker */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardContent className="p-6">
            <CurrencyBreakdownSection dateFrom={dateFrom} dateTo={dateTo} />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6">
            <BudgetTracker year={year} month={month} />
          </CardContent>
        </Card>
      </div>

      {/* Row 3.5: FX Impact */}
      <Card>
        <CardContent className="p-6">
          <FxImpactSection dateFrom={dateFrom} dateTo={dateTo} />
        </CardContent>
      </Card>

      {/* Row 4: Category Trends (keeps own period toggle) */}
      <Card>
        <CardContent className="p-6">
          <CategoryTrendsSection />
        </CardContent>
      </Card>

      {/* Row 5: Spending Heatmap (annual view) */}
      <Card className="overflow-hidden">
        <CardContent className="p-6">
          <SpendingHeatmap />
        </CardContent>
      </Card>
    </PageLayout>
  );
}
