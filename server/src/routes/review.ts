import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validator.js';
import { getReviewInbox } from '../services/review.service.js';

const router = Router();

const reviewQuerySchema = z.object({
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

router.get('/issues', validate(reviewQuerySchema, 'query'), async (req, res, next) => {
  try {
    const data = await getReviewInbox(req.query as { dateFrom?: string; dateTo?: string });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

export default router;
