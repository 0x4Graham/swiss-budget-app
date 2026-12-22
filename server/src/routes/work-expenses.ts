import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validator.js';
import { db } from '../db/connection.js';
import * as schema from '../db/schema.js';
import { and, eq, gte, lte, sql, desc } from 'drizzle-orm';
import { readFile, unlink } from 'fs/promises';
import { upload } from '../middleware/upload.js';
import { AppError } from '../middleware/error-handler.js';
import { applyExpenseMatches, previewExpenseReport } from '../services/expense-report.service.js';

const router = Router();

const dateRangeSchema = z.object({
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

/**
 * GET /api/work-expenses/summary
 * Returns work-related expense data for reporting.
 */
router.get('/summary', validate(dateRangeSchema, 'query'), async (req, res, next) => {
  try {
    const { dateFrom, dateTo } = req.query as { dateFrom?: string; dateTo?: string };

    const conditions = [
      eq(schema.transactions.isWorkRelated, true),
      eq(schema.transactions.isDuplicate, false),
    ];

    if (dateFrom) {
      conditions.push(gte(schema.transactions.date, dateFrom));
    }
    if (dateTo) {
      conditions.push(lte(schema.transactions.date, dateTo));
    }

    const whereClause = and(...conditions);

    // Fetch all matching transactions
    const transactions = await db
      .select({
        id: schema.transactions.id,
        date: schema.transactions.date,
        merchant: schema.transactions.merchant,
        description: schema.transactions.description,
        amount: schema.transactions.amount,
        amountChf: sql<number>`ABS(COALESCE(${schema.transactions.amountChf}, ${schema.transactions.amount}))`,
        currency: schema.transactions.currency,
        category: schema.transactions.category,
      })
      .from(schema.transactions)
      .where(whereClause)
      .orderBy(desc(schema.transactions.date));

    // Compute totals
    const totalAmount = transactions.reduce((sum, t) => sum + t.amountChf, 0);
    const transactionCount = transactions.length;

    // Group by category
    const categoryMap = new Map<string, { amount: number; count: number }>();
    for (const t of transactions) {
      const cat = t.category ?? 'Uncategorized';
      const entry = categoryMap.get(cat) ?? { amount: 0, count: 0 };
      entry.amount += t.amountChf;
      entry.count += 1;
      categoryMap.set(cat, entry);
    }
    const byCategory = Array.from(categoryMap.entries())
      .map(([category, { amount, count }]) => ({
        category,
        amount: Math.round(amount),
        count,
      }))
      .sort((a, b) => b.amount - a.amount);

    // Group by month
    const monthMap = new Map<string, number>();
    for (const t of transactions) {
      const month = t.date.slice(0, 7); // "YYYY-MM"
      monthMap.set(month, (monthMap.get(month) ?? 0) + t.amountChf);
    }
    const byMonth = Array.from(monthMap.entries())
      .map(([month, amount]) => ({ month, amount: Math.round(amount) }))
      .sort((a, b) => a.month.localeCompare(b.month));

    // Group by trip (cluster consecutive transactions within 3 days)
    const sorted = [...transactions].sort(
      (a, b) => a.date.localeCompare(b.date),
    );
    const trips: {
      trip: string;
      dateFrom: string;
      dateTo: string;
      amount: number;
      count: number;
    }[] = [];

    let currentTrip: typeof sorted = [];
    for (const t of sorted) {
      if (currentTrip.length === 0) {
        currentTrip.push(t);
        continue;
      }
      const lastDate = currentTrip[currentTrip.length - 1].date;
      const daysDiff =
        (new Date(t.date).getTime() - new Date(lastDate).getTime()) /
        (1000 * 60 * 60 * 24);
      if (daysDiff <= 3) {
        currentTrip.push(t);
      } else {
        trips.push(buildTrip(currentTrip));
        currentTrip = [t];
      }
    }
    if (currentTrip.length > 0) {
      trips.push(buildTrip(currentTrip));
    }

    res.json({
      success: true,
      data: {
        totalAmount: Math.round(totalAmount),
        transactionCount,
        byCategory,
        byMonth,
        byTrip: trips,
        transactions: transactions.map((t) => ({
          id: t.id,
          date: t.date,
          merchant: t.merchant,
          description: t.description,
          amount: t.amount,
          amountChf: t.amountChf,
          currency: t.currency,
          category: t.category,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

function buildTrip(txns: { date: string; merchant: string | null; amountChf: number }[]) {
  const dateFrom = txns[0].date;
  const dateTo = txns[txns.length - 1].date;
  const amount = Math.round(txns.reduce((sum, t) => sum + t.amountChf, 0));

  // Name by dominant merchant or month label
  const merchantCounts = new Map<string, number>();
  for (const t of txns) {
    const m = t.merchant ?? 'Unknown';
    merchantCounts.set(m, (merchantCounts.get(m) ?? 0) + 1);
  }
  let dominantMerchant = 'Unknown';
  let maxCount = 0;
  for (const [m, c] of merchantCounts) {
    if (c > maxCount) {
      maxCount = c;
      dominantMerchant = m;
    }
  }

  // Use month name as fallback label
  const monthLabel = new Date(dateFrom + 'T00:00:00').toLocaleString('en-US', {
    month: 'long',
    year: 'numeric',
  });
  const trip =
    txns.length >= 3 && dominantMerchant !== 'Unknown'
      ? `${dominantMerchant} - ${monthLabel}`
      : monthLabel;

  return { trip, dateFrom, dateTo, amount, count: txns.length };
}

/**
 * POST /api/work-expenses/report
 * Upload an expense report (Expensify CSV). Returns each line with the card payment it
 * matches. Read-only: nothing is flagged until /report/apply is called.
 */
router.post('/report', upload.single('file'), async (req, res, next) => {
  const file = (req as typeof req & { file?: Express.Multer.File }).file;
  try {
    if (!file) throw new AppError('MISSING_FILE', 'No file uploaded', 400);
    const preview = await previewExpenseReport(await readFile(file.path, 'utf-8'));
    if (preview.lines.length === 0) {
      throw new AppError('PARSE_ERROR', preview.errors[0] ?? 'No expense lines found in this file', 422);
    }
    res.json({ success: true, data: { fileName: file.originalname, ...preview } });
  } catch (err) {
    next(err);
  } finally {
    if (file) await unlink(file.path).catch(() => undefined);
  }
});

const applySchema = z.object({ transactionIds: z.array(z.number().int().positive()).min(1).max(500) });

/** POST /api/work-expenses/report/apply — flag the accepted payments as work expenses. */
router.post('/report/apply', validate(applySchema, 'body'), async (req, res, next) => {
  try {
    const { transactionIds } = req.body as z.infer<typeof applySchema>;
    res.json({ success: true, data: { flagged: await applyExpenseMatches(transactionIds) } });
  } catch (err) {
    next(err);
  }
});

export default router;
