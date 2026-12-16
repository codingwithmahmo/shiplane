const { createApp } = require('./app');
const { loadConfig } = require('./config');
const { createLogger } = require('./logger');
const { APP_VERSION } = require('./version');

const config = loadConfig();
const logger = createLogger(config.logLevel);
const app = createApp({ config, logger });

const server = app.listen(config.port, () => {
  logger.info('ShipLane started', { port: config.port, version: APP_VERSION, env: config.appEnv });
});

// Graceful shutdown: Kubernetes sends SIGTERM during a rolling update.
// Finish in-flight requests first so users see no errors during a deploy.
function shutdown(signal) {
  logger.info('shutting down', { signal });
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
