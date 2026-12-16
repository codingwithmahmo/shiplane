// Prometheus instrumentation exposed at GET /metrics.
const client = require('prom-client');

function createMetrics() {
  const register = new client.Registry();
  register.setDefaultLabels({ app: 'shiplane' });
  // Process CPU, memory, event loop lag, GC and so on.
  client.collectDefaultMetrics({ register });

  const httpRequestsTotal = new client.Counter({
    name: 'http_requests_total',
    help: 'Total HTTP requests',
    labelNames: ['method', 'route', 'status_code'],
    registers: [register],
  });

  const httpRequestDuration = new client.Histogram({
    name: 'http_request_duration_seconds',
    help: 'HTTP request latency in seconds',
    labelNames: ['method', 'route', 'status_code'],
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
    registers: [register],
  });

  const deploymentsTotal = new client.Counter({
    name: 'shiplane_deployments_total',
    help: 'Deployments triggered through ShipLane',
    labelNames: ['status'],
    registers: [register],
  });

  const appInfo = new client.Gauge({
    name: 'shiplane_app_info',
    help: 'Running application version (always 1)',
    labelNames: ['version'],
    registers: [register],
  });

  return { register, httpRequestsTotal, httpRequestDuration, deploymentsTotal, appInfo };
}

module.exports = { createMetrics };
