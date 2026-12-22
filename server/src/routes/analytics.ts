import { Router } from 'express';
import { z } from 'zod';
import {
  getSpendingByCategory,
  getCategoryTrends,
  getDailySpending,
  getTopMerchants,
  searchMerchants,
  getCurrencyBreakdown,
  getMonthlySummary,
  getTransactionsByCategory,
  getFxImpact,
} from '../services/analytics.service.js';
import { validate } from '../middleware/validator.js';

const router = Router();

const dateRangeSchema = z.object({
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

// GET /api/analytics/spending-by-category?dateFrom=...&dateTo=...
router.get('/spending-by-category', validate(dateRangeSchema, 'query'), async (req, res, next) => {
  try {
    const { dateFrom, dateTo } = req.query as unknown as z.infer<typeof dateRangeSchema>;
    const data = await getSpendingByCategory(dateFrom, dateTo);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// GET /api/analytics/category-trends?dateFrom=...&dateTo=...
router.get('/category-trends', validate(dateRangeSchema, 'query'), async (req, res, next) => {
  try {
    const { dateFrom, dateTo } = req.query as unknown as z.infer<typeof dateRangeSchema>;
    const data = await getCategoryTrends(dateFrom, dateTo);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// GET /api/analytics/daily-spending?dateFrom=...&dateTo=...
router.get('/daily-spending', validate(dateRangeSchema, 'query'), async (req, res, next) => {
  try {
    const { dateFrom, dateTo } = req.query as unknown as z.infer<typeof dateRangeSchema>;
    const data = await getDailySpending(dateFrom, dateTo);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// GET /api/analytics/category-transactions?dateFrom=...&dateTo=...&category=...
const categoryTxSchema = z.object({
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  category: z.string().min(1),
});

router.get('/category-transactions', validate(categoryTxSchema, 'query'), async (req, res, next) => {
  try {
    const { dateFrom, dateTo, category } = req.query as unknown as z.infer<typeof categoryTxSchema>;
    const data = await getTransactionsByCategory(dateFrom, dateTo, category);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// GET /api/analytics/top-merchants?dateFrom=...&dateTo=...&category=...
const topMerchantsSchema = z.object({
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  category: z.string().min(1).optional(),
});

router.get('/top-merchants', validate(topMerchantsSchema, 'query'), async (req, res, next) => {
  try {
    const { dateFrom, dateTo, category } = req.query as unknown as z.infer<typeof topMerchantsSchema>;
    const data = await getTopMerchants(dateFrom, dateTo, category);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

const merchantSearchSchema = z.object({
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  q: z.string().trim().min(1),
});

router.get('/merchant-search', validate(merchantSearchSchema, 'query'), async (req, res, next) => {
  try {
    const { dateFrom, dateTo, q } = req.query as unknown as z.infer<typeof merchantSearchSchema>;
    const data = await searchMerchants(dateFrom, dateTo, q);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// GET /api/analytics/currency-breakdown?dateFrom=...&dateTo=...
router.get('/currency-breakdown', validate(dateRangeSchema, 'query'), async (req, res, next) => {
  try {
    const { dateFrom, dateTo } = req.query as unknown as z.infer<typeof dateRangeSchema>;
    const data = await getCurrencyBreakdown(dateFrom, dateTo);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// GET /api/analytics/monthly-summary?dateFrom=...&dateTo=...
router.get('/monthly-summary', validate(dateRangeSchema, 'query'), async (req, res, next) => {
  try {
    const { dateFrom, dateTo } = req.query as unknown as z.infer<typeof dateRangeSchema>;
    const data = await getMonthlySummary(dateFrom, dateTo);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// GET /api/analytics/fx-impact?dateFrom=...&dateTo=...
router.get('/fx-impact', validate(dateRangeSchema, 'query'), async (req, res, next) => {
  try {
    const { dateFrom, dateTo } = req.query as unknown as z.infer<typeof dateRangeSchema>;
    const data = await getFxImpact(dateFrom, dateTo);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

export default router;
