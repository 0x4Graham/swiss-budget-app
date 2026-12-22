import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validator.js';
import { AppError } from '../middleware/error-handler.js';
import { getTransactions, exportTransactionsCsv, updateCategory, reEnrichChfAmounts, toggleWorkRelated } from '../services/transaction.service.js';
import type { TransactionFilters, ApiResponse } from '../types/index.js';

const router = Router();

const transactionFiltersSchema = z.object({
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  source: z.string().optional(),
  currency: z.string().optional(),
  category: z.string().optional(),
  transactionType: z.string().optional(),
  search: z.string().optional(),
  amountMin: z.coerce.number().optional(),
  amountMax: z.coerce.number().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(500).default(50),
  sortBy: z.enum(['date', 'amount', 'source', 'category', 'currency']).optional(),
  sortDir: z.enum(['asc', 'desc']).optional(),
});

const updateCategorySchema = z.object({
  category: z.string().min(1).max(100),
});

/**
 * GET /api/transactions
 * Query all transactions with optional filtering and pagination.
 */
router.get('/', validate(transactionFiltersSchema, 'query'), async (req, res, next) => {
  try {
    const filters = req.query as unknown as TransactionFilters;
    const result = await getTransactions(filters);

    const response: ApiResponse = {
      success: true,
      data: result.data,
      meta: {
        total: result.total,
        page: result.page,
        pageSize: result.pageSize,
      },
    };

    res.json(response);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/transactions/export/csv
 * Every transaction (duplicates excluded) as a CSV download.
 */
router.get('/export/csv', async (_req, res, next) => {
  try {
    const csv = await exportTransactionsCsv();
    res.set('Cache-Control', 'no-store').type('text/csv').attachment('transactions.csv').send(csv);
  } catch (err) {
    next(err);
  }
});

/**
 * PATCH /api/transactions/:id
 * Update the category of a single transaction.
 */
router.patch(
  '/:id',
  validate(updateCategorySchema, 'body'),
  async (req, res, next) => {
    try {
      const id = parseInt(String(req.params.id ?? ''), 10);
      if (isNaN(id)) {
        throw new AppError('INVALID_ID', 'Transaction ID must be a number', 400);
      }

      const { category } = req.body as { category: string };
      await updateCategory(id, category, 'manual');

      res.json({ success: true, data: { id, category } });
    } catch (err) {
      next(err);
    }
  },
);

/**
 * PATCH /api/transactions/:id/work-related
 * Toggle the work-related flag on a transaction.
 */
router.patch('/:id/work-related', async (req, res, next) => {
  try {
    const id = parseInt(String(req.params.id ?? ''), 10);
    if (isNaN(id)) {
      throw new AppError('INVALID_ID', 'Transaction ID must be a number', 400);
    }
    const result = await toggleWorkRelated(id);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/transactions/re-enrich
 * Re-compute amountChf for non-CHF transactions with missing or bad (1:1) conversions.
 */
router.post('/re-enrich', async (_req, res, next) => {
  try {
    const result = await reEnrichChfAmounts();
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

export default router;
