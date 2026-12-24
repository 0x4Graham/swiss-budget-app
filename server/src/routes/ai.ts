import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/connection.js';
import * as schema from '../db/schema.js';
import { eq, isNull } from 'drizzle-orm';
import {
  categorize,
  categorizeBatch,
  autoCategorize,
  getRules,
  addRule,
  learnFromOverride,
} from '../services/categorization.service.js';
import { validate } from '../middleware/validator.js';
import { AppError } from '../middleware/error-handler.js';

const router = Router();

const categorizeSchema = z.object({
  transactionId: z.number().int().positive(),
});

const addRuleSchema = z.object({
  pattern: z.string().min(1),
  category: z.string().min(1),
});

const learnSchema = z.object({
  transactionId: z.number().int().positive(),
  description: z.string().min(1),
  merchant: z.string().optional().nullable(),
  newCategory: z.string().min(1),
});

// POST /api/ai/categorize — categorize a single transaction
router.post('/categorize', validate(categorizeSchema, 'body'), async (req, res, next) => {
  try {
    const { transactionId } = req.body as z.infer<typeof categorizeSchema>;

    const txRows = await db
      .select()
      .from(schema.transactions)
      .where(eq(schema.transactions.id, transactionId))
      .limit(1);

    if (txRows.length === 0) {
      throw new AppError('NOT_FOUND', `Transaction ${transactionId} not found`, 404);
    }

    const tx = txRows[0]!;
    const result = await categorize({
      id: tx.id,
      description: tx.description,
      merchant: tx.merchant,
      category: tx.category,
      rawType: tx.rawType,
    });

    if (result) {
      await db
        .update(schema.transactions)
        .set({
          category: result.category,
          categoryConfidence: result.confidence,
          categorySource: result.source,
        })
        .where(eq(schema.transactions.id, transactionId));
    }

    res.json({ success: true, data: { transactionId, result } });
  } catch (err) {
    next(err);
  }
});

// POST /api/ai/categorize-batch — categorize all uncategorized transactions
router.post('/categorize-batch', async (_req, res, next) => {
  try {
    // Rules and merchant history first (also carries over shares/spreads/type fixes),
    // then the configured model for whatever is still unknown.
    const auto = await autoCategorize();

    const uncategorized = await db
      .select()
      .from(schema.transactions)
      .where(isNull(schema.transactions.category));

    const transactions = uncategorized.map((tx) => ({
      id: tx.id,
      description: tx.description,
      merchant: tx.merchant,
      category: tx.category,
      rawType: tx.rawType,
    }));

    const results = await categorizeBatch(transactions);
    const byModel = results.filter((r) => r.result !== null).length;

    res.json({
      success: true,
      data: {
        total: auto.total,
        categorized: auto.categorized + byModel,
        retyped: auto.retyped,
        treatmentsApplied: auto.treatmentsApplied,
        remaining: transactions.length - byModel,
        results,
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/ai/auto-categorize — rules + merchant history only: fast, deterministic, no model
router.post('/auto-categorize', async (_req, res, next) => {
  try {
    res.json({ success: true, data: await autoCategorize() });
  } catch (err) {
    next(err);
  }
});

// POST /api/ai/learn — learn from a manual override
router.post('/learn', validate(learnSchema, 'body'), async (req, res, next) => {
  try {
    const { transactionId, description, merchant, newCategory } = req.body as z.infer<typeof learnSchema>;
    await learnFromOverride(transactionId, description, merchant, newCategory);
    res.json({ success: true, data: { transactionId, newCategory } });
  } catch (err) {
    next(err);
  }
});

// GET /api/ai/rules — list all rules
router.get('/rules', async (_req, res, next) => {
  try {
    const data = await getRules();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// POST /api/ai/rules — add a manual rule
router.post('/rules', validate(addRuleSchema, 'body'), async (req, res, next) => {
  try {
    const { pattern, category } = req.body as z.infer<typeof addRuleSchema>;
    const data = await addRule(pattern, category);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

export default router;
