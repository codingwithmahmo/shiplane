const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const { APP_VERSION } = require('./version');
const { loadConfig } = require('./config');
const { createLogger } = require('./logger');
const { createMetrics } = require('./metrics');
const { createStore, ValidationError } = require('./store');

const startedAt = Date.now();

function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

function createApp(options = {}) {
  const config = options.config || loadConfig();
  const logger = options.logger || createLogger(config.logLevel);
  const metrics = options.metrics || createMetrics();
  const store = options.store || createStore();

  metrics.appInfo.labels(APP_VERSION).set(1);

  // Seed one demo project so the dashboard is never empty.
  if (options.seed !== false && store.listProjects().length === 0) {
    const p = store.addProject({ name: 'shiplane-web', repo: 'codingwithmahmo/shiplane', branch: 'main' });
    store.deploy(p.id, { trigger: 'seed' });
  }

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));

  // Request metrics + access logs.
  app.use((req, res, next) => {
    const end = metrics.httpRequestDuration.startTimer();
    res.on('finish', () => {
      // Use the route pattern (e.g. /api/projects/:id/deploy), never the raw URL, to keep label cardinality low.
      const route = req.route ? `${req.baseUrl}${req.route.path}` : 'unmatched';
      const labels = { method: req.method, route, status_code: String(res.statusCode) };
      const seconds = end(labels);
      metrics.httpRequestsTotal.inc(labels);
      if (route !== '/metrics' && route !== '/health') {
        const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
        logger[level]('request', {
          method: req.method,
          path: req.path,
          route,
          status: res.statusCode,
          duration_ms: Math.round(seconds * 1000),
          version: APP_VERSION,
        });
      }
    });
    next();
  });

  // ---- Operational endpoints ----
  app.get('/health', (req, res) => {
    res.json({
      status: 'ok',
      version: `App Version: ${APP_VERSION}`,
      appVersion: APP_VERSION,
      environment: config.appEnv,
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
    });
  });

  app.get('/ready', (req, res) => {
    res.json({ status: 'ready' });
  });

  app.get('/metrics', async (req, res, next) => {
    try {
      res.set('Content-Type', metrics.register.contentType);
      res.end(await metrics.register.metrics());
    } catch (err) {
      next(err);
    }
  });

  // ---- Product API ----
  const api = express.Router();

  api.get('/version', (req, res) => {
    res.json({ version: APP_VERSION, label: `App Version: ${APP_VERSION}` });
  });

  api.get('/projects', (req, res) => {
    res.json(store.listProjects());
  });

  api.post('/projects', (req, res) => {
    const project = store.addProject(req.body || {});
    logger.info('project created', { projectId: project.id, repo: project.repo });
    res.status(201).json(project);
  });

  api.get('/projects/:id', (req, res) => {
    const project = store.getProject(req.params.id);
    if (!project) return res.status(404).json({ error: 'project not found' });
    res.json({ ...project, deployments: store.listDeployments({ projectId: project.id }) });
  });

  api.post('/projects/:id/deploy', (req, res) => {
    const deployment = store.deploy(req.params.id, { commit: req.body?.commit, trigger: 'manual' });
    if (!deployment) return res.status(404).json({ error: 'project not found' });
    metrics.deploymentsTotal.inc({ status: 'success' });
    logger.info('deployment live', { deploymentId: deployment.id, project: deployment.project, commit: deployment.commit });
    res.status(201).json(deployment);
  });

  api.post('/projects/:id/rollback', (req, res) => {
    const deployment = store.rollback(req.params.id);
    if (!deployment) return res.status(404).json({ error: 'project not found' });
    metrics.deploymentsTotal.inc({ status: 'rollback' });
    logger.warn('rolled back', { deploymentId: deployment.id, project: deployment.project, commit: deployment.commit });
    res.json(deployment);
  });

  api.get('/deployments', (req, res) => {
    res.json(store.listDeployments());
  });

  // Simulates a Git push webhook. The shared token is a Kubernetes Secret, never stored in Git.
  api.post('/webhooks/push', (req, res) => {
    if (!config.webhookToken) return res.status(503).json({ error: 'webhook not configured' });
    if (!safeEqual(req.get('x-shiplane-token') || '', config.webhookToken)) {
      return res.status(401).json({ error: 'invalid token' });
    }
    const { repo, branch = 'main', commit } = req.body || {};
    const project = store.listProjects().find((p) => p.repo === repo && p.branch === branch);
    if (!project) return res.status(404).json({ error: 'no project for that repo and branch' });
    const deployment = store.deploy(project.id, { commit, trigger: 'git-push' });
    metrics.deploymentsTotal.inc({ status: 'success' });
    logger.info('deployment from webhook', { deploymentId: deployment.id, project: deployment.project });
    res.status(201).json(deployment);
  });

  // Returns 500 on purpose, only when CHAOS_ENABLED=true, to demo the 5xx alert and error logs.
  api.get('/chaos', (req, res) => {
    if (!config.chaosEnabled) return res.status(404).json({ error: 'chaos mode is off' });
    logger.error('chaos endpoint triggered a simulated failure', { route: '/api/chaos' });
    res.status(500).json({ error: 'simulated failure' });
  });

  app.use('/api', api);

  // ---- UI ----
  // The version is rendered on the server, so the footer is correct even before any JavaScript runs.
  const indexHtml = fs
    .readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8')
    .replaceAll('{{APP_VERSION}}', APP_VERSION)
    .replaceAll('{{APP_ENV}}', config.appEnv);
  app.get('/', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.type('html').send(indexHtml);
  });
  app.use(express.static(path.join(__dirname, '..', 'public'), { index: false, maxAge: 0 }));

  app.use((req, res) => res.status(404).json({ error: 'not found' }));

  app.use((err, req, res, next) => {
    if (err instanceof ValidationError) return res.status(400).json({ error: err.message });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'invalid JSON' });
    logger.error('unhandled error', { error: err.message });
    res.status(500).json({ error: 'internal error' });
  });

  return app;
}

module.exports = { createApp };
