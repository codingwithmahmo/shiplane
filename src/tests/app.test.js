const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { createApp } = require('../app/app');
const { APP_VERSION } = require('../app/version');
const { createMetrics } = require('../app/metrics');
const { createStore } = require('../app/store');

const silentLogger = { debug() {}, info() {}, warn() {}, error() {} };

function makeApp(configOverrides = {}) {
  const config = {
    port: 0,
    appEnv: 'test',
    appName: 'ShipLane',
    logLevel: 'error',
    chaosEnabled: false,
    webhookToken: '',
    ...configOverrides,
  };
  return createApp({ config, logger: silentLogger, metrics: createMetrics() });
}

describe('operational endpoints', () => {
  test('GET /health returns ok and the app version', async () => {
    const res = await request(makeApp()).get('/health').expect(200);
    assert.equal(res.body.status, 'ok');
    // Compare against the constant, so changing the version for the live demo never breaks the tests.
    assert.equal(res.body.version, `App Version: ${APP_VERSION}`);
    assert.equal(res.body.appVersion, APP_VERSION);
  });

  test('GET /ready returns ready', async () => {
    await request(makeApp()).get('/ready').expect(200, { status: 'ready' });
  });

  test('GET /metrics exposes Prometheus metrics', async () => {
    const app = makeApp();
    await request(app).get('/api/projects').expect(200);
    const res = await request(app).get('/metrics').expect(200);
    assert.match(res.headers['content-type'], /text\/plain/);
    assert.match(res.text, /http_requests_total\{.*route="\/api\/projects".*\} 1/);
    assert.match(res.text, /http_request_duration_seconds_bucket/);
    assert.match(res.text, /process_cpu_user_seconds_total/);
    assert.match(res.text, new RegExp(`shiplane_app_info\\{version="${APP_VERSION.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`));
  });
});

describe('UI', () => {
  test('GET / renders the version in the footer', async () => {
    const res = await request(makeApp()).get('/').expect(200);
    assert.match(res.headers['content-type'], /text\/html/);
    assert.ok(res.text.includes(`App Version: ${APP_VERSION}`));
    assert.ok(!res.text.includes('{{APP_VERSION}}'));
  });

  test('static assets are served', async () => {
    await request(makeApp()).get('/style.css').expect(200);
    await request(makeApp()).get('/app.js').expect(200);
  });
});

describe('projects and deployments API', () => {
  test('a seeded demo project exists', async () => {
    const res = await request(makeApp()).get('/api/projects').expect(200);
    assert.equal(res.body.length, 1);
    assert.equal(res.body[0].repo, 'codingwithmahmo/shiplane');
  });

  test('create, deploy and roll back a project', async () => {
    const app = makeApp();
    const created = await request(app)
      .post('/api/projects')
      .send({ name: 'client-portal', repo: 'acme/portal', branch: 'main' })
      .expect(201);
    const id = created.body.id;

    const d1 = await request(app).post(`/api/projects/${id}/deploy`).send({ commit: 'aaa1111' }).expect(201);
    assert.equal(d1.body.status, 'live');
    assert.deepEqual(d1.body.steps.map((s) => s.name), ['clone', 'build', 'test', 'scan', 'push', 'deploy']);

    await request(app).post(`/api/projects/${id}/deploy`).send({ commit: 'bbb2222' }).expect(201);

    const rb = await request(app).post(`/api/projects/${id}/rollback`).expect(200);
    assert.equal(rb.body.commit, 'aaa1111');
    assert.equal(rb.body.status, 'live');

    const detail = await request(app).get(`/api/projects/${id}`).expect(200);
    assert.deepEqual(detail.body.deployments.map((d) => d.status), ['rolled-back', 'live']);
  });

  test('rejects an invalid project', async () => {
    const res = await request(makeApp()).post('/api/projects').send({ name: 'x', repo: 'not a repo' }).expect(400);
    assert.match(res.body.error, /owner\/name/);
  });

  test('rejects invalid JSON', async () => {
    await request(makeApp()).post('/api/projects').set('Content-Type', 'application/json').send('{bad').expect(400);
  });

  test('rollback with no history returns 400', async () => {
    const app = makeApp();
    const p = await request(app).post('/api/projects').send({ name: 'new', repo: 'a/b' }).expect(201);
    await request(app).post(`/api/projects/${p.body.id}/rollback`).expect(400);
  });

  test('unknown project returns 404', async () => {
    await request(makeApp()).post('/api/projects/999/deploy').expect(404);
  });

  test('unknown route returns 404 JSON', async () => {
    const res = await request(makeApp()).get('/nope').expect(404);
    assert.equal(res.body.error, 'not found');
  });
});

describe('webhook and chaos', () => {
  test('webhook is disabled without a token', async () => {
    await request(makeApp()).post('/api/webhooks/push').send({}).expect(503);
  });

  test('webhook rejects a wrong token and accepts the right one', async () => {
    const app = makeApp({ webhookToken: 's3cret' });
    await request(app).post('/api/webhooks/push').set('x-shiplane-token', 'nope').send({}).expect(401);
    const res = await request(app)
      .post('/api/webhooks/push')
      .set('x-shiplane-token', 's3cret')
      .send({ repo: 'codingwithmahmo/shiplane', branch: 'main', commit: 'ccc3333' })
      .expect(201);
    assert.equal(res.body.trigger, 'git-push');
  });

  test('chaos endpoint is off by default and returns 500 when enabled', async () => {
    await request(makeApp()).get('/api/chaos').expect(404);
    await request(makeApp({ chaosEnabled: true })).get('/api/chaos').expect(500);
  });
});

describe('store', () => {
  test('deploying supersedes the previous live deployment', () => {
    const store = createStore();
    const p = store.addProject({ name: 'p', repo: 'o/r' });
    store.deploy(p.id);
    store.deploy(p.id);
    const statuses = store.listDeployments({ projectId: p.id }).map((d) => d.status);
    assert.deepEqual(statuses, ['live', 'superseded']);
  });
});
