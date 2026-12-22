import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validator.js';
import { AppError } from '../middleware/error-handler.js';
import { db } from '../db/connection.js';
import * as schema from '../db/schema.js';
import { eq } from 'drizzle-orm';
import type { ApiResponse } from '../types/index.js';

const router = Router();

const createAccountSchema = z.object({
  name: z.string().min(1).max(200),
  source: z.string().min(1).max(50),
  currency: z.string().min(3).max(3),
  currentBalance: z.number().optional(),
});

const updateAccountSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  source: z.string().min(1).max(50).optional(),
  currency: z.string().min(3).max(3).optional(),
  currentBalance: z.number().optional(),
});

/**
 * GET /api/accounts
 * List all accounts.
 */
router.get('/', async (_req, res, next) => {
  try {
    const accounts = await db.select().from(schema.accounts);
    const response: ApiResponse = { success: true, data: accounts };
    res.json(response);
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/accounts
 * Create a new account.
 */
router.post('/', validate(createAccountSchema, 'body'), async (req, res, next) => {
  try {
    const { name, source, currency, currentBalance } = req.body as {
      name: string;
      source: string;
      currency: string;
      currentBalance?: number;
    };

    const inserted = await db
      .insert(schema.accounts)
      .values({
        name,
        source,
        currency,
        currentBalance: currentBalance ?? null,
        lastUpdated: new Date().toISOString(),
      })
      .returning();

    const response: ApiResponse = { success: true, data: inserted[0] };
    res.status(201).json(response);
  } catch (err) {
    next(err);
  }
});

/**
 * PATCH /api/accounts/:id
 * Update an existing account (partial update).
 */
router.patch(
  '/:id',
  validate(updateAccountSchema, 'body'),
  async (req, res, next) => {
    try {
      const id = parseInt(String(req.params.id ?? ''), 10);
      if (isNaN(id)) {
        throw new AppError('INVALID_ID', 'Account ID must be a number', 400);
      }

      const updates = req.body as {
        name?: string;
        source?: string;
        currency?: string;
        currentBalance?: number;
      };

      const updateData: Record<string, unknown> = {};
      if (updates.name !== undefined) updateData.name = updates.name;
      if (updates.source !== undefined) updateData.source = updates.source;
      if (updates.currency !== undefined) updateData.currency = updates.currency;
      if (updates.currentBalance !== undefined) updateData.currentBalance = updates.currentBalance;
      updateData.lastUpdated = new Date().toISOString();

      const updated = await db
        .update(schema.accounts)
        .set(updateData)
        .where(eq(schema.accounts.id, id))
        .returning();

      if (updated.length === 0) {
        throw new AppError('NOT_FOUND', `Account ${id} not found`, 404);
      }

      const response: ApiResponse = { success: true, data: updated[0] };
      res.json(response);
    } catch (err) {
      next(err);
    }
  },
);

export default router;
