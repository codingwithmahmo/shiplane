// All configuration comes from environment variables.
// In Kubernetes, plain settings come from a ConfigMap and sensitive values from a Secret.
function loadConfig(env = process.env) {
  return {
    port: Number(env.PORT || 3000),
    appEnv: env.APP_ENV || 'development',
    appName: env.APP_NAME || 'ShipLane',
    logLevel: env.LOG_LEVEL || 'info',
    // Enables GET /api/chaos, which returns HTTP 500 on purpose so you can demo the 5xx alert.
    chaosEnabled: String(env.CHAOS_ENABLED || 'false').toLowerCase() === 'true',
    // Shared secret that a Git provider would send with a push webhook. Comes from a K8s Secret.
    webhookToken: env.WEBHOOK_TOKEN || '',
  };
}

module.exports = { loadConfig };
