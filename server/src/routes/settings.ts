import { Router } from 'express';
import { db } from '../db/connection.js';
import * as schema from '../db/schema.js';
import { desc } from 'drizzle-orm';
import * as ollamaService from '../services/ollama.service.js';
import { annualLimitFor } from '../services/pillar3a.service.js';
import { config } from '../config.js';

const router = Router();

router.get('/', async (_req, res) => {
  res.json({
    success: true,
    data: {
      appVersion: '1.0.0',
      pillar3aAnnualLimit: annualLimitFor(new Date().getFullYear()).limit,
      baseCurrency: 'CHF',
      features: {
        zerionEnabled: !!process.env.ZERION_API_KEY,
        finnhubEnabled: !!process.env.FINNHUB_API_KEY,
        ollamaEnabled: ollamaService.isEnabled(),
        ollamaModel: config().OLLAMA_MODEL,
        ollamaLocalOnly: !config().OLLAMA_ALLOW_REMOTE,
        ollamaAvailable: await ollamaService.isAvailable(),
      },
    },
  });
});

// Exchange rates endpoint — also mounted at /api/fx/rates via the fx prefix
router.get('/rates', async (_req, res, next) => {
  try {
    const rates = await db
      .select()
      .from(schema.exchangeRates)
      .orderBy(desc(schema.exchangeRates.date))
      .limit(50)
      .all();

    // Group by currency pair and take latest
    const latestRates: Record<string, (typeof rates)[0]> = {};
    for (const rate of rates) {
      const key = `${rate.baseCurrency}-${rate.targetCurrency}`;
      if (!latestRates[key]) {
        latestRates[key] = rate;
      }
    }

    res.json({ success: true, data: Object.values(latestRates) });
  } catch (err) {
    next(err);
  }
});

export default router;
