import { Router } from 'express';
import { getDataQuality } from '../services/data-quality.service.js';
import { getSourceFreshness } from '../services/freshness.service.js';

const router = Router();

router.get('/', async (_req, res, next) => {
  try {
    const data = await getDataQuality();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

router.get('/freshness', async (_req, res, next) => {
  try {
    res.json({ success: true, data: await getSourceFreshness() });
  } catch (err) {
    next(err);
  }
});

export default router;
