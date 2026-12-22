import { timingSafeEqual } from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger.js';
import { config } from '../config.js';

let warnedAuthDisabled = false;

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  // Length comparison leaks only length, not content
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

/**
 * HTTP Basic Auth middleware.
 *
 * Requires AUTH_USERNAME and AUTH_PASSWORD in production — the server refuses
 * all requests (503) if they are missing, unless AUTH_DISABLED=true is set
 * explicitly. In development, missing credentials disable auth with a warning.
 */
export function basicAuth(req: Request, res: Response, next: NextFunction): void {
  const { AUTH_USERNAME: username, AUTH_PASSWORD: password, AUTH_DISABLED, NODE_ENV } = config();

  if (!username || !password) {
    const explicitlyDisabled = AUTH_DISABLED;
    if (NODE_ENV === 'production' && !explicitlyDisabled) {
      res
        .status(503)
        .send(
          'Auth not configured: set AUTH_USERNAME and AUTH_PASSWORD (or AUTH_DISABLED=true to run without auth)'
        );
      return;
    }
    if (!warnedAuthDisabled) {
      warnedAuthDisabled = true;
      logger.warn(
        explicitlyDisabled
          ? 'AUTH_DISABLED=true — API is running without authentication'
          : 'AUTH_USERNAME/AUTH_PASSWORD not set — API is running without authentication (dev only)'
      );
    }
    next();
    return;
  }

  const header = req.headers.authorization;

  if (!header || !header.startsWith('Basic ')) {
    res.set('WWW-Authenticate', 'Basic realm="Budget App"');
    res.status(401).send('Authentication required');
    return;
  }

  const decoded = Buffer.from(header.slice(6), 'base64').toString();
  // Split on the first colon only — passwords may contain colons
  const sep = decoded.indexOf(':');
  const user = sep === -1 ? decoded : decoded.slice(0, sep);
  const pass = sep === -1 ? '' : decoded.slice(sep + 1);

  if (safeEqual(user, username) && safeEqual(pass, password)) {
    next();
    return;
  }

  res.set('WWW-Authenticate', 'Basic realm="Budget App"');
  res.status(401).send('Invalid credentials');
}
