const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, validFeedback, validContact } = require('./helpers');
const { loadConfig } = require('../config');

describe('app (rate limits off)', () => {
  let t;
  before(async () => { t = await setup(); });
  after(async () => { await t.teardown(); });

  test('GET /api/health checks the database', async () => {
    const res = await t.api().get('/api/health');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { status: 'ok' });
  });

  test('serves the frontend pages from public/ at their existing URLs', async () => {
    for (const page of ['/', '/index.html', '/home.html', '/about.html', '/contact.html']) {
      const res = await t.api().get(page);
      assert.equal(res.status, 200, page);
      assert.match(res.headers['content-type'], /text\/html/);
      // every local stylesheet/script the page links to is served too
      for (const [, asset] of res.text.matchAll(/(?:href|src)="((?:css|js)\/[^"]+)"/g)) {
        assert.equal((await t.api().get(`/${asset}`)).status, 200, `${page} -> ${asset}`);
      }
    }
  });

  test('never serves the repo root or server code', async () => {
    for (const p of ['/package.json', '/server/app.js', '/.env', '/.env.example', '/db/migrate.js', '/../package.json', '/%2e%2e/package.json']) {
      assert.equal((await t.api().get(p)).status, 404, p);
    }
  });

  test('unknown API routes return JSON 404', async () => {
    const res = await t.api().get('/api/nope');
    assert.equal(res.status, 404);
    assert.deepEqual(res.body, { error: { message: 'Not found' } });
  });

  test('security headers are set', async () => {
    const res = await t.api().get('/api/health');
    assert.ok(res.headers['content-security-policy']);
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.equal(res.headers['x-powered-by'], undefined);
  });

  test('CORS allows only CORS_ORIGIN', async () => {
    const ok = await t.api().get('/api/health').set('Origin', 'http://allowed.test');
    assert.equal(ok.headers['access-control-allow-origin'], 'http://allowed.test');
    const bad = await t.api().get('/api/health').set('Origin', 'http://evil.test');
    assert.equal(bad.headers['access-control-allow-origin'], undefined);
  });

  test('malformed JSON is a 400 without internals', async () => {
    const res = await t.api().post('/api/feedback').set('Content-Type', 'application/json').send('{"fullName": ');
    assert.equal(res.status, 400);
    assert.deepEqual(res.body, { error: { message: 'Malformed JSON body' } });
  });

  test('bodies over 10kb are rejected with 413', async () => {
    const res = await t.api().post('/api/feedback').send(validFeedback({ feedback: 'x'.repeat(20000) }));
    assert.equal(res.status, 413);
    assert.ok(res.body.error.message);
  });

  test('database errors return a generic 500 without SQL or stack', async () => {
    const original = t.pool.query;
    t.pool.query = async () => { throw Object.assign(new Error('relation "feedback" does not exist SELECT * FROM feedback'), { code: '42P01' }); };
    const errors = console.error;
    console.error = () => {};
    try {
      const res = await t.api().get('/api/feedback/stats');
      assert.equal(res.status, 500);
      assert.deepEqual(res.body, { error: { message: 'Internal server error' } });
    } finally {
      t.pool.query = original;
      console.error = errors;
    }
  });
});

describe('rate limiting', () => {
  let t;
  before(async () => { t = await setup({ rateLimit: true }); });
  after(async () => { await t.teardown(); });

  test('login is limited to 10 attempts per window', async () => {
    const statuses = [];
    for (let i = 0; i < 11; i++) {
      statuses.push((await t.api().post('/api/auth/login').send({ email: 'x@y.z', password: 'wrong' })).status);
    }
    assert.deepEqual(statuses, [...Array(10).fill(401), 429]);
  });

  test('writes are limited to 20 per window; reads are not', async () => {
    let last;
    for (let i = 0; i < 21; i++) last = await t.api().post('/api/contact').send(validContact());
    assert.equal(last.status, 429);
    assert.equal(last.body.error.message, 'Too many requests, please try again later');
    assert.equal((await t.api().get('/api/feedback')).status, 200);
  });
});

describe('config', () => {
  const good = {
    DATABASE_URL: 'postgres://x', JWT_SECRET: 'x'.repeat(32), ADMIN_EMAIL: 'a@b.c',
    ADMIN_PASSWORD_HASH: '$2b$12$' + 'a'.repeat(53), CORS_ORIGIN: 'http://a',
  };

  test('accepts a complete env', () => {
    assert.equal(loadConfig(good).port, 3000);
  });

  test('names every missing variable', () => {
    assert.throws(() => loadConfig({}), /DATABASE_URL, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD_HASH, CORS_ORIGIN/);
  });

  test('rejects a short JWT secret and a plain-text password', () => {
    assert.throws(() => loadConfig({ ...good, JWT_SECRET: 'short' }), /JWT_SECRET/);
    assert.throws(() => loadConfig({ ...good, ADMIN_PASSWORD_HASH: 'hunter2' }), /bcrypt/);
  });
});
