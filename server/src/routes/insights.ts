import { Router } from 'express';
import { z } from 'zod';
import { getMonthBrief } from '../services/insights.service.js';
import { validate } from '../middleware/validator.js';

const router = Router();

const insightsQuerySchema = z.object({
  year: z.string().regex(/^\d{4}$/).transform(Number),
  month: z.string().regex(/^([1-9]|1[0-2])$/).transform(Number),
});

// GET /api/insights?year=2026&month=3 — the month in a few lines (computed live)
router.get('/', validate(insightsQuerySchema, 'query'), async (req, res, next) => {
  try {
    const { year, month } = req.query as unknown as { year: number; month: number };
    res.json({ success: true, data: await getMonthBrief(year, month) });
  } catch (err) {
    next(err);
  }
});

export default router;
