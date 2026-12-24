import { Router } from 'express';
import { calculateNetWorth, getPortfolioOverview, takeSnapshot, getHistory, getNetWorthProjection, getNetWorthAttribution } from '../services/networth.service.js';
import * as llm from '../services/llm.service.js';
import { db } from '../db/connection.js';
import * as schema from '../db/schema.js';
import { and, eq } from 'drizzle-orm';

const router = Router();

router.get('/', async (_req, res, next) => {
  try {
    const data = await calculateNetWorth();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.get('/portfolio', async (_req, res, next) => {
  try {
    const data = await getPortfolioOverview();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.get('/history', async (_req, res, next) => {
  try {
    const data = await getHistory();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.get('/projection', async (req, res, next) => {
  try {
    const years = Math.min(50, Math.max(1, parseInt(req.query.years as string) || 30));
    const investmentReturn = parseFloat(req.query.investmentReturn as string) || 5;
    const propertyGrowth = parseFloat(req.query.propertyGrowth as string) || 1.5;
    const inflationRate = parseFloat(req.query.inflationRate as string) || 1;

    const data = await getNetWorthProjection({ years, investmentReturn, propertyGrowth, inflationRate });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.get('/attribution', async (_req, res, next) => {
  try {
    const data = await getNetWorthAttribution();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.post('/snapshot', async (_req, res, next) => {
  try {
    const data = await takeSnapshot();
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// GET /api/networth/health — AI-powered net worth health overview
router.get('/health', async (req, res, next) => {
  try {
    const forceRefresh = req.query.refresh === 'true';

    // Check cache first
    if (!forceRefresh) {
      const cached = await db
        .select()
        .from(schema.aiInsightsCache)
        .where(and(eq(schema.aiInsightsCache.year, 0), eq(schema.aiInsightsCache.month, 0)))
        .limit(1);

      if (cached.length > 0 && cached[0]) {
        const age = Date.now() - new Date(cached[0].generatedAt).getTime();
        // Cache for 24 hours
        if (age < 24 * 60 * 60 * 1000) {
          res.json({ success: true, data: JSON.parse(cached[0].insights) });
          return;
        }
      }
    }

    const summary = await calculateNetWorth();
    const history = await getHistory();

    // Build context from snapshots
    const recentSnapshots = history.slice(0, 5);
    const snapshotTrend = recentSnapshots.map(s =>
      `  ${s.date}: Net Worth ${fmt(s.netWorth ?? 0)} (Assets ${fmt(s.totalAssets ?? 0)})`
    ).join('\n');

    const allocationParts = [
      { name: 'Bank Accounts', value: summary.bankAccountsChf },
      { name: 'Investments', value: summary.investmentsChf },
      { name: 'Crypto', value: summary.cryptoChf },
      { name: 'Pillar 3a', value: summary.pillar3aChf },
      { name: 'Property Equity', value: summary.propertyEquity },
    ];
    const totalAssets = summary.totalAssets;
    const allocationStr = allocationParts
      .filter(p => p.value > 0)
      .map(p => `  - ${p.name}: ${fmt(p.value)} (${((p.value / totalAssets) * 100).toFixed(1)}%)`)
      .join('\n');

    const prompt = `You are a Swiss personal finance advisor. Analyze this person's net worth and provide a health assessment with 4-6 insights.

NET WORTH SUMMARY:
- Total Net Worth: ${fmt(summary.netWorth)}
- Total Assets: ${fmt(summary.totalAssets)}
- Liabilities: ${fmt(summary.totalLiabilities)}
- Property Value: ${fmt(summary.propertyValueTotal)} (${(summary.ownershipShare * 100).toFixed(0)}% ownership)
- Mortgage Outstanding: ${fmt(summary.mortgageOutstanding)}
- LTV: ${summary.propertyValueTotal > 0 ? ((summary.mortgageOutstanding / summary.propertyValueTotal) * 100).toFixed(1) : 'N/A'}%

ASSET ALLOCATION:
${allocationStr}

RECENT SNAPSHOTS:
${snapshotTrend || '  No historical snapshots available'}

For each insight, output exactly one line in this JSON format (no markdown, no code fences):
{"severity":"positive|warning|info","title":"short title max 6 words","description":"1-2 sentence specific insight with CHF amounts"}

Consider:
- Asset diversification (is too much in one bucket?)
- Swiss-specific benchmarks (LTV thresholds: 66% is ideal, 80% is maximum)
- Liquidity (enough cash vs locked assets?)
- Retirement readiness (Pillar 3a utilization)
- Crypto exposure risk
- Property equity growth
- Overall financial health grade

Output ONLY the JSON lines, nothing else.`;

    const response = await llm.generate(prompt, { temperature: 0.4, maxTokens: 800 });

    const insights: Array<{ severity: string; title: string; description: string }> = [];
    if (response) {
      const lines = response.split('\n').filter(l => l.trim().startsWith('{'));
      for (const line of lines) {
        try {
          const obj = JSON.parse(line.trim());
          if (obj.severity && typeof obj.title === 'string' && obj.title.trim() &&
              typeof obj.description === 'string' && obj.description.trim()) {
            insights.push({
              severity: ['warning', 'positive', 'info'].includes(obj.severity) ? obj.severity : 'info',
              title: obj.title,
              description: obj.description,
            });
          }
        } catch { /* skip bad lines */ }
      }
    }

    if (insights.length === 0) {
      // A temporary model outage must not suppress the next assessment for 24 hours.
      res.json({ success: true, data: generateFallbackHealth(summary) });
      return;
    }

    // Cache the result (year=0, month=0 means "net worth health")
    await db
      .delete(schema.aiInsightsCache)
      .where(and(eq(schema.aiInsightsCache.year, 0), eq(schema.aiInsightsCache.month, 0)));
    await db.insert(schema.aiInsightsCache).values({
      year: 0,
      month: 0,
      insights: JSON.stringify(insights),
      generatedAt: new Date().toISOString(),
    });

    res.json({ success: true, data: insights });
  } catch (err) {
    next(err);
  }
});

function fmt(n: number): string {
  return new Intl.NumberFormat('de-CH', { style: 'currency', currency: 'CHF', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(n);
}

function generateFallbackHealth(s: NetWorthSummary) {
  const insights: Array<{ severity: string; title: string; description: string }> = [];
  const ltv = s.propertyValueTotal > 0 ? (s.mortgageOutstanding / s.propertyValueTotal) * 100 : 0;

  if (ltv > 0 && ltv <= 66) {
    insights.push({ severity: 'positive', title: 'Healthy LTV ratio', description: `Your loan-to-value of ${ltv.toFixed(1)}% is within the ideal Swiss range below 66%.` });
  } else if (ltv > 66) {
    insights.push({ severity: 'warning', title: 'LTV above Swiss ideal', description: `Your LTV of ${ltv.toFixed(1)}% is above the recommended 66% threshold. Consider reducing mortgage principal.` });
  }

  const cryptoPct = s.totalAssets > 0 ? (s.cryptoChf / s.totalAssets) * 100 : 0;
  if (cryptoPct > 20) {
    insights.push({ severity: 'warning', title: 'High crypto concentration', description: `${cryptoPct.toFixed(0)}% of your assets are in crypto. Consider rebalancing for stability.` });
  }

  insights.push({ severity: 'info', title: 'Net worth overview', description: `Total net worth of ${fmt(s.netWorth)} across diversified assets.` });
  return insights;
}

// Need the type for the fallback function
type NetWorthSummary = Awaited<ReturnType<typeof calculateNetWorth>>;

export default router;
