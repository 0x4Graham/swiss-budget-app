import { Router } from 'express';
import { z } from 'zod';
import { getMonthlyReconciliation, getMonthlySummary, getTrend } from '../services/monthly.service.js';
import { validate } from '../middleware/validator.js';
import { AppError } from '../middleware/error-handler.js';

const router = Router();

const yearMonthSchema = z.object({
  year: z.string().regex(/^\d{4}$/).transform(Number),
  month: z.string().regex(/^([1-9]|1[0-2])$/).transform(Number),
});

const trendQuerySchema = z.object({
  months: z
    .string()
    .optional()
    .transform((v) => (v ? parseInt(v, 10) : 12))
    .refine((v) => v >= 1 && v <= 60, { message: 'months must be between 1 and 60' }),
});

// GET /api/monthly/trend — must be registered BEFORE /:year/:month to avoid route conflict
router.get('/trend', validate(trendQuerySchema, 'query'), async (req, res, next) => {
  try {
    const { months } = req.query as unknown as { months: number };
    const data = await getTrend(months);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// GET /api/monthly/:year/:month/reconciliation
router.get('/:year/:month/reconciliation', validate(yearMonthSchema, 'params'), async (req, res, next) => {
  try {
    const { year, month } = req.params as unknown as { year: number; month: number };
    const data = await getMonthlyReconciliation(year, month);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// GET /api/monthly/:year/:month
router.get('/:year/:month', validate(yearMonthSchema, 'params'), async (req, res, next) => {
  try {
    const { year, month } = req.params as unknown as { year: number; month: number };

    if (month < 1 || month > 12) {
      throw new AppError('VALIDATION_ERROR', 'Month must be between 1 and 12', 400);
    }

    const data = await getMonthlySummary(year, month);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

export default router;
