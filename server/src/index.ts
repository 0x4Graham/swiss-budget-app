// Must come first: other modules read process.env while they load.
import './scripts/load-env.js';
import app from './app.js';
import { config } from './config.js';
import { logger } from './utils/logger.js';

const { HOST, PORT } = config();

app.listen(PORT, HOST, (err) => {
  if (err) {
    logger.error({ err }, `Could not listen on ${HOST}:${PORT}`);
    process.exit(1);
  }
  logger.info(`Server running on http://${HOST}:${PORT}`);
});
