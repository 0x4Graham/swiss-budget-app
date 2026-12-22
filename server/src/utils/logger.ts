import { config } from '../config.js';
import pino from 'pino';
import { safeError } from './safe-error.js';

export const logger = pino({
  serializers: { err: safeError, error: safeError },
  redact: { paths: ['apiKey', 'api_key', 'password', 'token', 'headers.authorization'], censor: '[REDACTED]' },
  transport: config().NODE_ENV !== 'production'
    ? { target: 'pino-pretty', options: { colorize: true } }
    : undefined,
  level: config().LOG_LEVEL,
});
