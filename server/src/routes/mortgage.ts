import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validator.js';
import {
  getMortgage,
  createMortgage,
  updateMortgage,
  getAmortizationLog,
  addAmortization,
  getProjection,
} from '../services/mortgage.service.js';

const router = Router();

const createMortgageSchema = z.object({
  propertyName: z.string().optional(),
  propertyValue: z.number().positive().optional(),
  purchasePrice: z.number().positive().optional(),
  tranche: z.number().int().min(1).max(3).optional(),
  principal: z.number().positive(),
  interestRate: z.number().min(0).max(1),
  rateType: z.string().optional(),
  fixedRateEndDate: z.string().optional(),
  startDate: z.string(),
  ownershipShare: z.number().min(0).max(1).optional(),
});

const updateMortgageSchema = createMortgageSchema.partial();

const addAmortizationSchema = z.object({
  mortgageId: z.number().int().positive(),
  date: z.string(),
  amount: z.number().positive(),
  type: z.enum(['direct', 'indirect', 'amortization', 'interest', 'other']),
  notes: z.string().optional(),
});

router.get('/', async (_req, res, next) => {
  try {
    const data = await getMortgage();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.post('/', validate(createMortgageSchema), async (req, res, next) => {
  try {
    const data = await createMortgage(req.body);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', validate(updateMortgageSchema), async (req, res, next) => {
  try {
    const id = parseInt(String(req.params.id), 10);
    const data = await updateMortgage(id, req.body);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.post('/amortization', validate(addAmortizationSchema), async (req, res, next) => {
  try {
    const { mortgageId, ...rest } = req.body;
    const data = await addAmortization(mortgageId, rest);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.get('/amortization/:mortgageId', async (req, res, next) => {
  try {
    const mortgageId = parseInt(req.params.mortgageId, 10);
    const data = await getAmortizationLog(mortgageId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.get('/projection', async (_req, res, next) => {
  try {
    const data = await getProjection();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

export default router;
