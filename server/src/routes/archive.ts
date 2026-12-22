import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validator.js';
import { getReportSnapshot, listReportSnapshots, saveReportSnapshot } from '../services/archive.service.js';

const router = Router();

const archiveBody = z.object({
  year: z.number().int().min(2000).max(2100),
  month: z.number().int().min(1).max(12),
  title: z.string().min(1).max(200),
  summary: z.any(),
  report: z.any(),
  notes: z.string().optional().nullable(),
});

router.get('/reports', async (_req, res, next) => {
  try {
    const data = await listReportSnapshots();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.get('/reports/:year/:month', async (req, res, next) => {
  try {
    const year = Number(req.params.year);
    const month = Number(req.params.month);
    const data = await getReportSnapshot(year, month);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.post('/reports', validate(archiveBody, 'body'), async (req, res, next) => {
  try {
    const body = req.body as {
      year: number;
      month: number;
      title: string;
      summary: unknown;
      report: unknown;
      notes?: string | null;
    };
    const data = await saveReportSnapshot(body);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

export default router;
