import { Router } from 'express';
import { z } from 'zod';
import {
  detectSubscriptions,
  getSubscriptions,
  updateSubscription,
  deleteSubscription,
  getSubscriptionStats,
  getCategoryBreakdown,
  getPriceIncreases,
  getAnnualSavingsOpportunities,
  getMonthlyCostHistory,
} from '../services/subscription.service.js';
import { validate } from '../middleware/validator.js';

const router = Router();

// GET /api/subscriptions
router.get('/', async (_req, res, next) => {
  try {
    const data = await getSubscriptions();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// POST /api/subscriptions/detect
router.post('/detect', async (_req, res, next) => {
  try {
    const result = await detectSubscriptions();
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

// GET /api/subscriptions/stats
router.get('/stats', async (_req, res, next) => {
  try {
    const data = await getSubscriptionStats();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// GET /api/subscriptions/categories
router.get('/categories', async (_req, res, next) => {
  try {
    const data = await getCategoryBreakdown();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// GET /api/subscriptions/price-increases
router.get('/price-increases', async (_req, res, next) => {
  try {
    const data = await getPriceIncreases();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// GET /api/subscriptions/annual-savings
router.get('/annual-savings', async (_req, res, next) => {
  try {
    const data = await getAnnualSavingsOpportunities();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

const costHistorySchema = z.object({
  months: z.coerce.number().int().min(1).max(36).default(12),
});

// GET /api/subscriptions/cost-history?months=12
router.get('/cost-history', validate(costHistorySchema, 'query'), async (req, res, next) => {
  try {
    const { months } = req.query as unknown as z.infer<typeof costHistorySchema>;
    const data = await getMonthlyCostHistory(months);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

const updateSchema = z.object({
  merchantName: z.string().optional(),
  category: z.string().optional(),
  status: z.enum(['active', 'cancelled', 'paused']).optional(),
  isConfirmed: z.boolean().optional(),
  billingCycle: z.enum(['monthly', 'annual']).optional(),
  notes: z.string().optional(),
});

// PATCH /api/subscriptions/:id
router.patch('/:id', validate(updateSchema, 'body'), async (req, res, next) => {
  try {
    const id = parseInt(req.params.id as string, 10);
    const data = await updateSubscription(id, req.body as Record<string, unknown>);
    if (!data) {
      res.status(404).json({ success: false, error: { message: 'Subscription not found' } });
      return;
    }
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/subscriptions/:id
router.delete('/:id', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id as string, 10);
    await deleteSubscription(id);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

export default router;
