import { Router } from 'express';
import { z } from 'zod';
import {
  getBudgets,
  createBudget,
  updateBudget,
  deleteBudget,
  getBudgetStatus,
  getBudgetPlan,
} from '../services/budget.service.js';
import { getUpcoming } from '../services/upcoming.service.js';
import { validate } from '../middleware/validator.js';

const router = Router();

const createBudgetSchema = z.object({
  category: z.string().min(1),
  monthlyLimit: z.number().positive(),
  currency: z.string().default('CHF'),
});

const updateBudgetSchema = z.object({
  category: z.string().min(1).optional(),
  monthlyLimit: z.number().positive().optional(),
  currency: z.string().optional(),
});

const yearMonthParamsSchema = z.object({
  year: z.string().regex(/^\d{4}$/).transform(Number),
  month: z.string().regex(/^([1-9]|1[0-2])$/).transform(Number),
});

const idParamSchema = z.object({
  id: z.string().regex(/^\d+$/).transform(Number),
});

// GET /api/budgets
router.get('/', async (_req, res, next) => {
  try {
    const data = await getBudgets();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// POST /api/budgets
router.post('/', validate(createBudgetSchema, 'body'), async (req, res, next) => {
  try {
    const { category, monthlyLimit, currency } = req.body as z.infer<typeof createBudgetSchema>;
    const data = await createBudget(category, monthlyLimit, currency);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// GET /api/budgets/status/:year/:month — registered before /:id to avoid param capture
router.get('/status/:year/:month', validate(yearMonthParamsSchema, 'params'), async (req, res, next) => {
  try {
    const { year, month } = req.params as unknown as { year: number; month: number };
    const data = await getBudgetStatus(year, month);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// GET /api/budgets/plan/:year/:month — budgets with pace, projection and suggested limits
router.get('/plan/:year/:month', validate(yearMonthParamsSchema, 'params'), async (req, res, next) => {
  try {
    const { year, month } = req.params as unknown as { year: number; month: number };
    const data = await getBudgetPlan(year, month);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// GET /api/budgets/upcoming?days=30 — recurring bills and income expected soon
router.get('/upcoming', async (req, res, next) => {
  try {
    const days = Math.min(Math.max(Number(req.query.days) || 30, 7), 120);
    res.json({ success: true, data: await getUpcoming(days) });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/budgets/:id
router.patch('/:id', validate(idParamSchema, 'params'), validate(updateBudgetSchema, 'body'), async (req, res, next) => {
  try {
    const { id } = req.params as unknown as { id: number };
    const updates = req.body as z.infer<typeof updateBudgetSchema>;
    const data = await updateBudget(id, updates);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/budgets/:id
router.delete('/:id', validate(idParamSchema, 'params'), async (req, res, next) => {
  try {
    const { id } = req.params as unknown as { id: number };
    await deleteBudget(id);
    res.json({ success: true, data: { id } });
  } catch (err) {
    next(err);
  }
});

export default router;
