import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validator.js';
import { getReconciliation, upsertStatementBalance } from '../services/reconciliation.service.js';

const router = Router();

const paramsSchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  month: z.coerce.number().int().min(1).max(12),
});

const statementSchema = z.object({
  accountId: z.number().int().positive(),
  year: z.number().int().min(2000).max(2100),
  month: z.number().int().min(1).max(12),
  openingBalance: z.number(),
  closingBalance: z.number(),
  currency: z.string().min(3).max(3),
  notes: z.string().optional().nullable(),
});

router.get('/:year/:month', validate(paramsSchema, 'params'), async (req, res, next) => {
  try {
    const { year, month } = req.params as unknown as { year: number; month: number };
    const data = await getReconciliation(year, month);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.post('/statement', validate(statementSchema, 'body'), async (req, res, next) => {
  try {
    const data = await upsertStatementBalance(req.body as z.infer<typeof statementSchema>);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

export default router;
