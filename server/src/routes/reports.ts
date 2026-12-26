import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { db } from '../db/connection.js';
import * as schema from '../db/schema.js';
import { and, gte, lt, eq } from 'drizzle-orm';
import * as llm from '../services/llm.service.js';
import { logger } from '../utils/logger.js';
import { validate } from '../middleware/validator.js';
import { getIncomeAndInvested, getPersonalCosts, type PersonalCost } from '../services/monthly.service.js';

/** Inclusive last day for an exclusive YYYY-MM-01 month end. */
function dayBefore(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** Day a personal cost lands on: its own date, or the 1st for a spread bill paid in another month. */
function costDate(cost: PersonalCost): string {
  return cost.row.date.startsWith(cost.month) ? cost.row.date : `${cost.month}-01`;
}

const router = Router();

const reportParamsSchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  month: z.coerce.number().int().min(1).max(12),
});

router.get('/:year/:month', validate(reportParamsSchema, 'params'), async (req, res, next) => {
  try {
    const { year, month } = req.params as unknown as z.infer<typeof reportParamsSchema>;
    const start = `${year}-${String(month).padStart(2, '0')}-01`;
    const endMonth = month === 12 ? 1 : month + 1;
    const endYear = month === 12 ? year + 1 : year;
    const end = `${endYear}-${String(endMonth).padStart(2, '0')}-01`;

    // Previous month for comparison
    const prevMonth = month === 1 ? 12 : month - 1;
    const prevYear = month === 1 ? year - 1 : year;
    const prevStart = `${prevYear}-${String(prevMonth).padStart(2, '0')}-01`;

    const rows = await db
      .select()
      .from(schema.transactions)
      .where(
        and(
          gte(schema.transactions.date, start),
          lt(schema.transactions.date, end),
          eq(schema.transactions.isDuplicate, false),
        ),
      );

    // Totals
    // Spending is the personal view: joint share, refunds netted, lumpy bills spread.
    const costs = await getPersonalCosts(start, dayBefore(end));
    const prevCosts = await getPersonalCosts(prevStart, dayBefore(start));

    const { income, invested } = await getIncomeAndInvested(start, dayBefore(end));
    const spending = costs.reduce((sum, c) => sum + c.costChf, 0);

    const { income: prevIncome, invested: prevInvested } = await getIncomeAndInvested(prevStart, dayBefore(start));
    const prevSpending = prevCosts.reduce((sum, c) => sum + c.costChf, 0);

    const saved = income - spending;
    const savingsRate = income > 0 ? (saved / income) * 100 : 0;

    // Spending by category
    const categoryMap = new Map<string, { total: number; count: number }>();
    for (const { row: r, costChf: amt } of costs) {
      const cat = r.category || 'Uncategorized';
      const entry = categoryMap.get(cat) || { total: 0, count: 0 };
      entry.total += amt;
      entry.count++;
      categoryMap.set(cat, entry);
    }
    const byCategory = Array.from(categoryMap.entries())
      .map(([category, { total, count }]) => ({
        category,
        total: Math.round(total * 100) / 100,
        count,
        percentage: spending > 0 ? Math.round((total / spending) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.total - a.total);

    // Top merchants
    const merchantMap = new Map<string, { total: number; count: number; category: string }>();
    for (const { row: r, costChf: amt } of costs) {
      const name = r.merchant || r.description;
      const entry = merchantMap.get(name) || { total: 0, count: 0, category: r.category || 'Uncategorized' };
      entry.total += amt;
      entry.count++;
      merchantMap.set(name, entry);
    }
    const topMerchants = Array.from(merchantMap.entries())
      .map(([merchant, { total, count, category }]) => ({
        merchant,
        total: Math.round(total * 100) / 100,
        count,
        category,
      }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 10);

    // Daily spending pattern
    const dailyMap = new Map<string, number>();
    for (const cost of costs) {
      const date = costDate(cost);
      dailyMap.set(date, (dailyMap.get(date) || 0) + cost.costChf);
    }
    const dailySpending = Array.from(dailyMap.entries())
      .map(([date, total]) => ({ date, total: Math.round(total * 100) / 100 }))
      .sort((a, b) => a.date.localeCompare(b.date));

    // Transaction type counts
    const txCounts = { income: 0, spending: 0, investment: 0, transfer: 0 };
    for (const r of rows) {
      const type = r.transactionType as keyof typeof txCounts;
      if (type in txCounts) txCounts[type]++;
    }

    // Generate commentary insights — try AI first, fall back to rule-based
    const commentaryInput = {
      income, spending, invested, saved, savingsRate,
      prevIncome, prevSpending, prevInvested,
      byCategory, topMerchants, txCounts,
      month, year,
    };
    const commentary = await generateAICommentary(commentaryInput) || generateCommentary(commentaryInput);

    res.json({
      success: true,
      data: {
        year,
        month,
        summary: {
          income: Math.round(income * 100) / 100,
          spending: Math.round(spending * 100) / 100,
          invested: Math.round(invested * 100) / 100,
          saved: Math.round(saved * 100) / 100,
          savingsRate: Math.round(savingsRate * 10) / 10,
          transactionCount: rows.length,
          txCounts,
        },
        comparison: {
          income: Math.round(prevIncome * 100) / 100,
          spending: Math.round(prevSpending * 100) / 100,
          invested: Math.round(prevInvested * 100) / 100,
          incomeChange: prevIncome > 0 ? Math.round(((income - prevIncome) / prevIncome) * 1000) / 10 : null,
          spendingChange: prevSpending > 0 ? Math.round(((spending - prevSpending) / prevSpending) * 1000) / 10 : null,
        },
        byCategory,
        topMerchants,
        dailySpending,
        commentary,
      },
    });
  } catch (err) {
    next(err);
  }
});

interface CommentaryInput {
  income: number;
  spending: number;
  invested: number;
  saved: number;
  savingsRate: number;
  prevIncome: number;
  prevSpending: number;
  prevInvested: number;
  byCategory: Array<{ category: string; total: number; count: number; percentage: number }>;
  topMerchants: Array<{ merchant: string; total: number; count: number; category: string }>;
  txCounts: { income: number; spending: number; investment: number; transfer: number };
  month: number;
  year: number;
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function fmt(n: number): string {
  return new Intl.NumberFormat('de-CH', { style: 'currency', currency: 'CHF', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(n);
}

function reportOptions(maxTokens: number) {
  return {
    temperature: 0.5,
    maxTokens,
    disableReasoning: config().OPENAI_COMPATIBLE_DISABLE_REPORT_REASONING,
  };
}

async function generateAICommentary(d: CommentaryInput): Promise<string[] | null> {
  if (!llm.isEnabled()) return null;

  const monthName = MONTH_NAMES[d.month - 1] ?? '';

  const categoryBreakdown = d.byCategory
    .slice(0, 8)
    .map((c) => `  - ${c.category}: ${fmt(c.total)} (${c.percentage}%, ${c.count} txns)`)
    .join('\n');

  const merchantList = d.topMerchants
    .slice(0, 5)
    .map((m) => `  - ${m.merchant}: ${fmt(m.total)} (${m.count} txns, ${m.category})`)
    .join('\n');

  const prompt = `You are a personal finance advisor for someone living in Switzerland. Analyze their ${monthName} ${d.year} spending report and provide 4-7 concise, actionable insights.

FINANCIAL SUMMARY:
- Income: ${fmt(d.income)}
- Spending: ${fmt(d.spending)}
- Invested: ${fmt(d.invested)}
- Saved: ${fmt(d.saved)}
- Savings Rate: ${d.savingsRate.toFixed(1)}%
- Previous Month: Income ${fmt(d.prevIncome)}, Spending ${fmt(d.prevSpending)}

SPENDING BY CATEGORY:
${categoryBreakdown}

TOP MERCHANTS:
${merchantList}

TRANSACTION COUNTS: ${d.txCounts.income} income, ${d.txCounts.spending} spending, ${d.txCounts.investment} investment, ${d.txCounts.transfer} transfer

RULES:
- Write each insight as a single, complete sentence or two
- Be specific with numbers (use CHF amounts)
- Compare to previous month where relevant
- Flag concerns but also highlight positives
- Swiss context: CHF 400-600/month groceries is typical for one person, 20%+ savings rate is good
- Do NOT use bullet points, numbering, or markdown
- Output each insight on its own line, separated by newlines
- No headers, no intro, no conclusion — just the insights`;

  logger.info('Requesting AI commentary');
  const response = await llm.generate(prompt, reportOptions(800));
  if (!response) {
    logger.warn('Model returned no response for commentary');
    return null;
  }

  logger.info({ responseLength: response.length }, 'AI commentary response');

  const lines = response
    .split('\n')
    .map((l) => l.trim().replace(/^(?:[-•*]|\d+[.)])\s+/, ''))
    .filter((l) => l.length > 20);

  logger.info({ lineCount: lines.length }, 'Parsed AI commentary lines');
  return lines.length >= 3 ? lines : null;
}

function generateCommentary(d: CommentaryInput): string[] {
  const lines: string[] = [];
  const monthName = MONTH_NAMES[d.month - 1] ?? '';

  // Overall verdict
  if (d.savingsRate >= 40) {
    lines.push(`Strong month. You saved ${d.savingsRate.toFixed(1)}% of income in ${monthName} — well above the 20% benchmark.`);
  } else if (d.savingsRate >= 20) {
    lines.push(`Solid month. A ${d.savingsRate.toFixed(1)}% savings rate in ${monthName} keeps you on track.`);
  } else if (d.savingsRate >= 0) {
    lines.push(`Tight month. ${d.savingsRate.toFixed(1)}% savings rate — you broke even but there's room to improve.`);
  } else {
    lines.push(`You overspent in ${monthName} — spending exceeded income by ${fmt(Math.abs(d.saved))}. Review discretionary categories below.`);
  }

  // Month-over-month spending change
  if (d.prevSpending > 0) {
    const spendChange = ((d.spending - d.prevSpending) / d.prevSpending) * 100;
    if (spendChange > 20) {
      lines.push(`Spending jumped ${spendChange.toFixed(0)}% vs last month (${fmt(d.prevSpending)} → ${fmt(d.spending)}). Check if this was one-off purchases or a trend.`);
    } else if (spendChange < -20) {
      lines.push(`Spending dropped ${Math.abs(spendChange).toFixed(0)}% vs last month — good discipline.`);
    }
  }

  // Investment activity
  if (d.invested > 0) {
    lines.push(`You invested ${fmt(d.invested)} this month across ${d.txCounts.investment} transactions.`);
  }

  // Top spending category warning
  const topCat = d.byCategory[0];
  if (topCat && topCat.percentage > 30) {
    lines.push(`${topCat.category} dominated spending at ${topCat.percentage}% (${fmt(topCat.total)}). ${topCat.count > 5 ? `That's ${topCat.count} transactions — a frequent habit.` : 'Check if this was a one-off or recurring.'}`);
  }

  // Dining out analysis
  const diningOut = d.byCategory.find(c => c.category === 'Dining Out');
  const coffee = d.byCategory.find(c => c.category === 'Coffee');
  const foodOut = (diningOut?.total ?? 0) + (coffee?.total ?? 0);
  const foodOutCount = (diningOut?.count ?? 0) + (coffee?.count ?? 0);
  if (foodOutCount > 15) {
    const avgPerVisit = foodOut / foodOutCount;
    lines.push(`Dining out + coffee: ${foodOutCount} visits totalling ${fmt(foodOut)} (avg ${fmt(avgPerVisit)}/visit). That's ${fmt(foodOut * 12)} annualized.`);
  }

  // Groceries benchmark (Switzerland: ~CHF 400-600/month for single person)
  const groceries = d.byCategory.find(c => c.category === 'Groceries');
  if (groceries && groceries.total > 800) {
    lines.push(`Groceries at ${fmt(groceries.total)} is on the higher end for Switzerland. Check if bulk purchases or shared household costs are included.`);
  }

  // Transport
  const transport = d.byCategory.find(c => c.category === 'Transport');
  if (transport && transport.total > 400) {
    lines.push(`Transport costs of ${fmt(transport.total)} across ${transport.count} transactions — consider if ride-sharing (Uber/Bolt) spend can shift to public transit.`);
  }

  // Top merchant callout
  const topMerchant = d.topMerchants[0];
  if (topMerchant && topMerchant.total > 500) {
    lines.push(`Biggest single merchant: ${topMerchant.merchant} at ${fmt(topMerchant.total)} (${topMerchant.count} tx${topMerchant.count > 1 ? 's' : ''}).`);
  }

  // Subscriptions check
  const subs = d.byCategory.find(c => c.category === 'Subscriptions');
  if (subs && subs.total > 100) {
    lines.push(`Subscriptions totalled ${fmt(subs.total)} — review whether all ${subs.count} services are still actively used.`);
  }

  return lines;
}

// -------------------------
// Chat endpoint — ask questions about a monthly report
// -------------------------
const chatSchema = z.object({
  question: z.string().min(1).max(1000),
  history: z.array(z.object({
    role: z.enum(['user', 'assistant']),
    content: z.string(),
  })).optional().default([]),
});

router.post('/:year/:month/chat', validate(chatSchema, 'body'), async (req, res, next) => {
  try {
    const year = parseInt(req.params.year as string, 10);
    const month = parseInt(req.params.month as string, 10);
    const { question, history } = req.body as z.infer<typeof chatSchema>;

    const start = `${year}-${String(month).padStart(2, '0')}-01`;
    const endMonth = month === 12 ? 1 : month + 1;
    const endYear = month === 12 ? year + 1 : year;
    const end = `${endYear}-${String(endMonth).padStart(2, '0')}-01`;

    // Fetch transaction data for context
    const rows = await db
      .select()
      .from(schema.transactions)
      .where(
        and(
          gte(schema.transactions.date, start),
          lt(schema.transactions.date, end),
          eq(schema.transactions.isDuplicate, false),
        ),
      );

    const { income, invested } = await getIncomeAndInvested(start, dayBefore(end));
    let spending = 0;
    const categoryMap = new Map<string, { total: number; count: number }>();
    const merchantMap = new Map<string, { total: number; count: number; category: string }>();

    for (const { row: r, costChf: amt } of await getPersonalCosts(start, dayBefore(end))) {
      spending += amt;
      const cat = r.category || 'Uncategorized';
      const catEntry = categoryMap.get(cat) || { total: 0, count: 0 };
      catEntry.total += amt;
      catEntry.count++;
      categoryMap.set(cat, catEntry);

      const merchant = r.merchant || r.description;
      const mEntry = merchantMap.get(merchant) || { total: 0, count: 0, category: cat };
      mEntry.total += amt;
      mEntry.count++;
      merchantMap.set(merchant, mEntry);
    }

    const saved = income - spending;
    const savingsRate = income > 0 ? (saved / income) * 100 : 0;

    const categoryBreakdown = Array.from(categoryMap.entries())
      .sort((a, b) => b[1].total - a[1].total)
      .slice(0, 10)
      .map(([cat, { total, count }]) => `  - ${cat}: ${fmt(total)} (${count} txns)`)
      .join('\n');

    const topMerchants = Array.from(merchantMap.entries())
      .sort((a, b) => b[1].total - a[1].total)
      .slice(0, 10)
      .map(([name, { total, count, category }]) => `  - ${name}: ${fmt(total)} (${count} txns, ${category})`)
      .join('\n');

    const monthName = MONTH_NAMES[month - 1] ?? '';

    const systemContext = `You are a helpful personal finance advisor for someone living in Switzerland. You have access to their ${monthName} ${year} financial data.

FINANCIAL SUMMARY:
- Income: ${fmt(income)}
- Spending: ${fmt(spending)}
- Invested: ${fmt(invested)}
- Saved: ${fmt(saved)}
- Savings rate (percentage of income left after spending): ${savingsRate.toFixed(1)}%
- Total Transactions: ${rows.length}

SPENDING BY CATEGORY:
${categoryBreakdown}

TOP MERCHANTS:
${topMerchants}

Use the figures above for totals and percentages. When asked how much is left, use the saved amount or savings rate. Be specific with CHF amounts. Keep responses concise (2-4 sentences unless they ask for detail). Use a conversational, friendly tone. If they ask about something not in the data, say so honestly.`;

    // Build messages array with conversation history
    const messages = [
      { role: 'system' as const, content: systemContext },
      ...history.map(h => ({ role: h.role as 'user' | 'assistant', content: h.content })),
      { role: 'user' as const, content: question },
    ];

    const { aiProvider, aiEnabled } = llm.modelSettings();
    if (!aiEnabled || (aiProvider === 'ollama' && !await llm.isAvailable())) {
      res.json({
        success: true,
        data: { answer: 'AI assistant is currently unavailable. Check your model settings.' },
      });
      return;
    }

    const answer = await llm.chat(messages, reportOptions(512));

    res.json({
      success: true,
      data: { answer: answer || 'Sorry, I couldn\'t generate a response. Try again.' },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
