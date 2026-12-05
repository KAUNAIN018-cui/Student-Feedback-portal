const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { setup, validContact, ADMIN_EMAIL, ADMIN_PASSWORD } = require('./helpers');

let t;
before(async () => { t = await setup(); });
after(async () => { await t.teardown(); });
beforeEach(async () => { await t.reset(); });

describe('POST /api/contact', () => {
  test('201 and stores the message', async () => {
    const res = await t.api().post('/api/contact').send(validContact());
    assert.equal(res.status, 201);
    assert.equal(typeof res.body.id, 'number');
    const { rows } = await t.pool.query('SELECT email, subject, newsletter, phone FROM contact_messages');
    assert.deepEqual(rows, [{ email: 'grace@example.com', subject: 'support', newsletter: true, phone: '+1 555 123 4567' }]);
  });

  test('phone and newsletter are optional', async () => {
    const body = validContact();
    delete body.phone;
    delete body.newsletter;
    const res = await t.api().post('/api/contact').send(body);
    assert.equal(res.status, 201);
    const { rows } = await t.pool.query('SELECT phone, newsletter FROM contact_messages');
    assert.deepEqual(rows, [{ phone: null, newsletter: false }]);
  });

  const invalid = [
    ['missing firstName', { firstName: '' }, 'firstName'],
    ['missing lastName', { lastName: undefined }, 'lastName'],
    ['bad email', { email: 'not-an-email' }, 'email'],
    ['email with space', { email: 'a b@c.com' }, 'email'],
    ['unknown subject', { subject: 'spam' }, 'subject'],
    ['missing subject', { subject: undefined }, 'subject'],
    ['short message', { message: 'too short' }, 'message'],
    ['long message', { message: 'x'.repeat(1001) }, 'message'],
    ['bad phone', { phone: 'call me maybe' }, 'phone'],
    ['newsletter as string', { newsletter: 'yes' }, 'newsletter'],
  ];
  for (const [name, over, field] of invalid) {
    test(`400 for ${name}`, async () => {
      const res = await t.api().post('/api/contact').send(validContact(over));
      assert.equal(res.status, 400);
      assert.ok(res.body.error.fields[field], JSON.stringify(res.body));
    });
  }

  test('SQL-injection-shaped input is stored verbatim', async () => {
    const msg = "'); DELETE FROM contact_messages; --  hello there";
    const res = await t.api().post('/api/contact').send(validContact({ message: msg, lastName: "O'Brien" }));
    assert.equal(res.status, 201);
    const { rows } = await t.pool.query('SELECT message, last_name FROM contact_messages');
    assert.deepEqual(rows, [{ message: msg, last_name: "O'Brien" }]);
  });
});

describe('GET /api/contact (admin only)', () => {
  test('401 without a token, 401 with a bad token', async () => {
    assert.equal((await t.api().get('/api/contact')).status, 401);
    assert.equal((await t.api().get('/api/contact').set('Authorization', 'Bearer garbage')).status, 401);
  });

  test('401 for a token without the admin role', async () => {
    const token = jwt.sign({ role: 'user' }, t.config.jwtSecret);
    assert.equal((await t.api().get('/api/contact').set('Authorization', `Bearer ${token}`)).status, 401);
  });

  test('401 for an unsigned (alg none) token', async () => {
    const token = jwt.sign({ role: 'admin' }, null, { algorithm: 'none' });
    assert.equal((await t.api().get('/api/contact').set('Authorization', `Bearer ${token}`)).status, 401);
  });

  test('X-Edit-Token does not grant access', async () => {
    assert.equal((await t.api().get('/api/contact').set('X-Edit-Token', 'anything')).status, 401);
  });

  test('admin gets all messages, newest first', async () => {
    await t.api().post('/api/contact').send(validContact({ firstName: 'First' }));
    await t.api().post('/api/contact').send(validContact({ firstName: 'Second' }));
    const token = await t.adminToken();
    const res = await t.api().get('/api/contact').set('Authorization', `Bearer ${token}`);
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.body));
    assert.deepEqual(res.body.map((m) => m.firstName), ['Second', 'First']);
    assert.deepEqual(Object.keys(res.body[0]).sort(), ['createdAt', 'email', 'firstName', 'id', 'lastName', 'message', 'newsletter', 'phone', 'subject']);
  });
});

describe('POST /api/auth/login', () => {
  test('valid credentials return a short-lived admin JWT', async () => {
    const res = await t.api().post('/api/auth/login').send({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
    assert.equal(res.status, 200);
    const payload = jwt.verify(res.body.token, t.config.jwtSecret);
    assert.equal(payload.role, 'admin');
    assert.ok(payload.exp - payload.iat <= 3600);
  });

  test('email is case- and whitespace-insensitive', async () => {
    const res = await t.api().post('/api/auth/login').send({ email: `  ${ADMIN_EMAIL.toUpperCase()} `, password: ADMIN_PASSWORD });
    assert.equal(res.status, 200);
  });

  test('401 with the same message for wrong password and wrong email', async () => {
    const a = await t.api().post('/api/auth/login').send({ email: ADMIN_EMAIL, password: 'wrong' });
    const b = await t.api().post('/api/auth/login').send({ email: 'someone@else.com', password: ADMIN_PASSWORD });
    assert.equal(a.status, 401);
    assert.equal(b.status, 401);
    assert.deepEqual(a.body, b.body);
    assert.equal(a.body.token, undefined);
  });

  test('400 for missing or non-string fields', async () => {
    for (const body of [{}, { email: ADMIN_EMAIL }, { password: 'x' }, { email: ['a'], password: 'x' }, { email: ADMIN_EMAIL, password: { $ne: '' } }]) {
      const res = await t.api().post('/api/auth/login').send(body);
      assert.equal(res.status, 400, JSON.stringify(body));
    }
  });

  test('SQL-injection-shaped credentials are just wrong credentials', async () => {
    const res = await t.api().post('/api/auth/login').send({ email: "admin@test.local' --", password: "' OR '1'='1" });
    assert.equal(res.status, 401);
  });
});
