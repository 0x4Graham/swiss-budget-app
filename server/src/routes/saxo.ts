/**
 * Saxo integration routes — connection lifecycle and manual sync.
 *
 * `/connect` and `/callback` exist purely for the one-time browser consent that
 * mints the first refresh token; everything afterwards runs headless. All data
 * endpoints here are read-only.
 */
import { Router } from 'express';
import { randomBytes } from 'crypto';
import { saxoClient, SaxoNotConnectedError } from '../external/saxo.client.js';
import {
  syncSaxoPortfolio,
  diffSaxoAgainstStored,
  resolveInstrumentsForKnownIsins,
  verifySaxoConnection,
  SaxoSimWriteError,
} from '../services/saxo.service.js';
import { AppError } from '../middleware/error-handler.js';
import { logger } from '../utils/logger.js';
import { config } from '../config.js';

const router = Router();

/**
 * Pending OAuth `state` values. In-memory is the right scope: the value is
 * single-use, only valid across one browser round-trip, and a server restart
 * mid-flow should invalidate it rather than leave a replayable token behind.
 */
const pendingStates = new Map<string, number>();
const STATE_TTL_MS = 10 * 60 * 1000;

function rememberState(state: string): void {
  const now = Date.now();
  for (const [key, issued] of pendingStates) {
    if (now - issued > STATE_TTL_MS) pendingStates.delete(key);
  }
  pendingStates.set(state, now);
}

function consumeState(state: string): boolean {
  const issued = pendingStates.get(state);
  if (issued === undefined) return false;
  pendingStates.delete(state);
  return Date.now() - issued <= STATE_TTL_MS;
}

/** Where the integration stands — safe to call before anything is configured. */
router.get('/status', async (_req, res, next) => {
  try {
    res.json({ success: true, data: await saxoClient.getStatus() });
  } catch (err) {
    next(err);
  }
});

/** Step 1 of the one-time consent: redirect the browser to Saxo. */
router.get('/connect', (_req, res, next) => {
  try {
    if (!saxoClient.isConfigured()) {
      throw new AppError(
        'SAXO_NOT_CONFIGURED',
        'Set SAXO_APP_KEY and SAXO_APP_SECRET in .env first (register an app at developer.saxo).',
        400
      );
    }
    const state = randomBytes(16).toString('hex');
    rememberState(state);
    res.redirect(saxoClient.buildAuthorizationUrl(state));
  } catch (err) {
    next(err);
  }
});

/** Step 2: Saxo redirects back here with the authorization code. */
router.get('/callback', async (req, res, next) => {
  try {
    const { code, state, error, error_description: description } = req.query as Record<string, string>;

    if (error) {
      throw new AppError('SAXO_AUTH_DENIED', `Saxo returned "${error}": ${description ?? ''}`, 400);
    }
    if (!code || !state) {
      throw new AppError('SAXO_AUTH_INVALID', 'Missing code or state in the Saxo callback', 400);
    }
    if (!consumeState(state)) {
      // Either forged, replayed, or the server restarted mid-flow.
      throw new AppError('SAXO_AUTH_STATE', 'Unrecognised or expired state — start again at /api/saxo/connect', 400);
    }

    await saxoClient.exchangeCode(code);

    // Saxo tokens expire within the hour, so this browser visit *is* the sync
    // window — running it now means one click refreshes holdings, instead of
    // connecting and then racing to trigger a sync before the token dies.
    // Simulation is excluded: its positions are not the user's.
    let summary: string;
    try {
      if (config().SAXO_ENVIRONMENT === 'sim') {
        const v = await verifySaxoConnection();
        summary =
          `<p>Connected to <strong>simulation</strong> as ${v.clientName ?? 'unknown'} — ` +
          `${v.positionCount} position(s), cash ${v.cashBalance ?? '—'} ${v.cashCurrency ?? ''}.</p>` +
          `<p style="color:#a15c00">Simulation data is never written to your holdings. ` +
          `Switch <code>SAXO_ENVIRONMENT</code> to <code>live</code> to sync for real.</p>`;
      } else {
        const r = await syncSaxoPortfolio();
        summary =
          `<p>Synced <strong>${r.positions} position(s)</strong>` +
          (r.totalValueChf !== null ? ` worth ${Math.round(r.totalValueChf).toLocaleString('en-CH')} CHF` : '') +
          `, ${r.accountsUpdated} account balance(s).</p>` +
          (r.unmappedPositions.length
            ? `<p style="color:#a15c00">No ISIN mapping yet for: ${r.unmappedPositions.join(', ')}</p>`
            : '');
      }
    } catch (syncErr) {
      logger.warn({ err: syncErr }, 'Saxo connected but the follow-up sync failed');
      summary =
        `<p style="color:#a15c00">Connected, but the sync failed: ` +
        `${String(syncErr).slice(0, 200)}</p>`;
    }

    // Rendered rather than JSON: this lands in a browser tab.
    res.type('html').send(
      `<!doctype html><meta charset="utf-8">
       <title>Saxo connected</title>
       <body style="font-family:-apple-system,system-ui,sans-serif;max-width:34rem;margin:4rem auto;line-height:1.5">
         <h1>Saxo connected</h1>
         ${summary}
         <p style="color:#666">Saxo tokens expire about an hour after issue, so scheduled runs will skip
            Saxo and use stored holdings. Come back to this page whenever you want fresh positions.</p>
       </body>`
    );
  } catch (err) {
    next(err);
  }
});

/** Fetch and report without writing — the only data call sim permits. */
router.get('/verify', async (_req, res, next) => {
  try {
    res.json({ success: true, data: await verifySaxoConnection() });
  } catch (err) {
    if (err instanceof SaxoNotConnectedError) {
      next(new AppError('SAXO_NOT_CONNECTED', err.message, 409));
      return;
    }
    next(err);
  }
});

/** Pull positions and balances now. Refused against the simulation environment. */
router.post('/sync', async (_req, res, next) => {
  try {
    const result = await syncSaxoPortfolio();
    res.json({ success: true, data: result });
  } catch (err) {
    if (err instanceof SaxoSimWriteError) {
      next(new AppError('SAXO_SIM_WRITE_BLOCKED', err.message, 400));
      return;
    }
    if (err instanceof SaxoNotConnectedError) {
      next(new AppError('SAXO_NOT_CONNECTED', err.message, 409));
      return;
    }
    next(err);
  }
});

/** Compare live quantities against the stored snapshot without writing. */
router.get('/diff', async (_req, res, next) => {
  try {
    const differences = await diffSaxoAgainstStored();
    res.json({ success: true, data: { differences, count: differences.length } });
  } catch (err) {
    if (err instanceof SaxoNotConnectedError) {
      next(new AppError('SAXO_NOT_CONNECTED', err.message, 409));
      return;
    }
    next(err);
  }
});

/** Extend the UIC ↔ ISIN bridge for any ISINs not yet mapped. */
router.post('/instruments/resolve', async (_req, res, next) => {
  try {
    const resolved = await resolveInstrumentsForKnownIsins();
    logger.info({ resolved }, 'Saxo instrument resolve requested');
    res.json({ success: true, data: { resolved } });
  } catch (err) {
    if (err instanceof SaxoSimWriteError) {
      next(new AppError('SAXO_SIM_WRITE_BLOCKED', err.message, 400));
      return;
    }
    if (err instanceof SaxoNotConnectedError) {
      next(new AppError('SAXO_NOT_CONNECTED', err.message, 409));
      return;
    }
    next(err);
  }
});

export default router;
