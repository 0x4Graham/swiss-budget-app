import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validator.js';
import {
  getAccounts,
  createAccount,
  updateAccount,
  deleteAccount,
  addContribution,
  getContributions,
  getAnnualLimit,
} from '../services/pillar3a.service.js';

const router = Router();

const createAccountSchema = z.object({
  provider: z.string().min(1),
  accountNumber: z.string().optional(),
  strategy: z.string().optional(),
  currentBalance: z.number().min(0).optional(),
  linkedToMortgage: z.boolean().optional(),
  linkedMortgageId: z.number().int().positive().optional().nullable(),
});

const updateAccountSchema = createAccountSchema.partial();

const contributionSchema = z.object({
  amount: z.number().positive(),
  date: z.string().optional(),
  mortgageTrancheId: z.number().int().positive().optional(),
  notes: z.string().optional(),
});

router.get('/', async (_req, res, next) => {
  try {
    const data = await getAccounts();
    const limitInfo = await getAnnualLimit();
    const totalYtd = data
      .filter((a) => !a.isExcluded)
      .reduce((sum, a) => sum + (a.ytdContribution ?? 0), 0);
    res.json({ success: true, data, meta: { ...limitInfo, totalYtd } });
  } catch (err) {
    next(err);
  }
});

router.post('/', validate(createAccountSchema), async (req, res, next) => {
  try {
    const data = await createAccount(req.body);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', validate(updateAccountSchema), async (req, res, next) => {
  try {
    const id = parseInt(String(req.params.id), 10);
    const data = await updateAccount(id, req.body);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    const data = await deleteAccount(id);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/contribution', validate(contributionSchema), async (req, res, next) => {
  try {
    const id = parseInt(String(req.params.id), 10);
    const data = await addContribution(id, req.body);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/contributions', async (req, res, next) => {
  try {
    const id = parseInt(String(req.params.id), 10);
    const data = await getContributions(id);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

export default router;
