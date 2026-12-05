const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { setup, validFeedback } = require('./helpers');

let t;
before(async () => { t = await setup(); });
after(async () => { await t.teardown(); });
beforeEach(async () => { await t.reset(); });

const create = (over) => t.api().post('/api/feedback').send(validFeedback(over));

describe('POST /api/feedback', () => {
  test('creates an item and returns a one-time edit token', async () => {
    const res = await create({ fullName: '  Ada Lovelace  ', rating: '4' });
    assert.equal(res.status, 201);
    const { item, editToken } = res.body;
    assert.equal(typeof editToken, 'string');
    assert.ok(editToken.length >= 40);
    assert.deepEqual(Object.keys(item).sort(), ['courseName', 'createdAt', 'feedback', 'fullName', 'id', 'instructorName', 'rating', 'updatedAt']);
    assert.equal(item.fullName, 'Ada Lovelace', 'input is trimmed');
    assert.equal(item.rating, 4, 'string rating is coerced to an int');
    assert.equal(typeof item.id, 'number');
  });

  test('stores only a SHA-256 hash of the edit token', async () => {
    const { body } = await create();
    const { rows } = await t.pool.query('SELECT edit_token_hash FROM feedback WHERE id = $1', [body.item.id]);
    assert.match(rows[0].edit_token_hash, /^[0-9a-f]{64}$/);
    assert.notEqual(rows[0].edit_token_hash, body.editToken);
  });

  test('each item gets a different token', async () => {
    const a = await create();
    const b = await create();
    assert.notEqual(a.body.editToken, b.body.editToken);
  });

  const invalid = [
    ['missing fullName', { fullName: undefined }, 'fullName'],
    ['blank fullName', { fullName: '   ' }, 'fullName'],
    ['1-char fullName', { fullName: 'A' }, 'fullName'],
    ['101-char fullName', { fullName: 'a'.repeat(101) }, 'fullName'],
    ['non-string courseName', { courseName: 42 }, 'courseName'],
    ['missing instructorName', { instructorName: '' }, 'instructorName'],
    ['rating 0', { rating: 0 }, 'rating'],
    ['rating 6', { rating: 6 }, 'rating'],
    ['rating 3.5', { rating: 3.5 }, 'rating'],
    ['rating "abc"', { rating: 'abc' }, 'rating'],
    ['rating missing', { rating: undefined }, 'rating'],
    ['feedback 9 chars', { feedback: '123456789' }, 'feedback'],
    ['feedback 1001 chars', { feedback: 'x'.repeat(1001) }, 'feedback'],
    ['feedback as object', { feedback: { $gt: '' } }, 'feedback'],
  ];
  for (const [name, over, field] of invalid) {
    test(`400 for ${name}`, async () => {
      const res = await create(over);
      assert.equal(res.status, 400);
      assert.equal(res.body.error.message, 'Validation failed');
      assert.ok(res.body.error.fields[field], `fields.${field} is set: ${JSON.stringify(res.body)}`);
    });
  }

  test('accepts boundary lengths (2-char name, 10 and 1000-char feedback)', async () => {
    assert.equal((await create({ fullName: 'Al', feedback: 'x'.repeat(10) })).status, 201);
    assert.equal((await create({ feedback: 'x'.repeat(1000) })).status, 201);
  });

  test('reports every invalid field at once', async () => {
    const res = await t.api().post('/api/feedback').send({});
    assert.equal(res.status, 400);
    assert.deepEqual(Object.keys(res.body.error.fields).sort(), ['courseName', 'feedback', 'fullName', 'instructorName', 'rating']);
  });

  test('400 for a JSON array body', async () => {
    const res = await t.api().post('/api/feedback').send([validFeedback()]);
    assert.equal(res.status, 400);
  });

  test('SQL-injection-shaped input is stored verbatim, not executed', async () => {
    const evil = "Robert'); DROP TABLE feedback; --";
    const res = await create({ fullName: evil, feedback: "x' OR '1'='1'; DELETE FROM feedback; --" });
    assert.equal(res.status, 201);
    assert.equal(res.body.item.fullName, evil);
    const { rows } = await t.pool.query('SELECT count(*)::int AS n FROM feedback');
    assert.equal(rows[0].n, 1);
  });
});

describe('GET /api/feedback', () => {
  beforeEach(async () => {
    const rows = [
      ['Alice', 'Web Technologies', 'Dr. Ali', 5, 'Loved the Express assignment a lot.'],
      ['Bob', 'Database Systems', 'Prof. Sara', 3, 'Normalization lectures were too fast.'],
      ['Carol', 'Operating Systems', 'Dr. Usman', 1, 'Scheduling chapter was confusing 100% of the time.'],
      ['Dan', 'Web Technologies', 'Dr. Ali', 4, 'Good labs on CSS grid and flexbox_layout.'],
      ['Eve', 'Computer Networks', 'Prof. Kamran', 2, 'Slides were hard to follow in class.'],
    ];
    // Insert with explicit, distinct timestamps so newest/oldest are deterministic.
    for (const [i, [fullName, courseName, instructorName, rating, feedback]] of rows.entries()) {
      await t.pool.query(
        `INSERT INTO feedback (full_name, course_name, instructor_name, rating, feedback, edit_token_hash, created_at)
         VALUES ($1, $2, $3, $4, $5, repeat('a', 64), now() - make_interval(days => $6))`,
        [fullName, courseName, instructorName, rating, feedback, 10 - i],
      );
    }
  });

  const names = (res) => res.body.items.map((i) => i.fullName);

  test('defaults: newest first, page 1, limit 10, with total', async () => {
    const res = await t.api().get('/api/feedback');
    assert.equal(res.status, 200);
    assert.equal(res.body.total, 5);
    assert.deepEqual(names(res), ['Eve', 'Dan', 'Carol', 'Bob', 'Alice']);
    assert.equal(res.body.items[0].editTokenHash, undefined, 'never exposes the token hash');
    assert.equal(res.body.items[0].edit_token_hash, undefined);
  });

  test('sort=oldest', async () => {
    assert.deepEqual(names(await t.api().get('/api/feedback?sort=oldest')), ['Alice', 'Bob', 'Carol', 'Dan', 'Eve']);
  });

  test('sort=rating-high and rating-low', async () => {
    assert.deepEqual(names(await t.api().get('/api/feedback?sort=rating-high')), ['Alice', 'Dan', 'Bob', 'Eve', 'Carol']);
    assert.deepEqual(names(await t.api().get('/api/feedback?sort=rating-low')), ['Carol', 'Eve', 'Bob', 'Dan', 'Alice']);
  });

  test('rating filter', async () => {
    const res = await t.api().get('/api/feedback?rating=4');
    assert.deepEqual(names(res), ['Dan']);
    assert.equal(res.body.total, 1);
  });

  test('search is case-insensitive across name, course, instructor and text', async () => {
    assert.deepEqual(names(await t.api().get('/api/feedback?search=web technologies')), ['Dan', 'Alice']);
    assert.deepEqual(names(await t.api().get('/api/feedback?search=KAMRAN')), ['Eve']);
    assert.deepEqual(names(await t.api().get('/api/feedback?search=express')), ['Alice']);
    assert.deepEqual(names(await t.api().get('/api/feedback?search=carol')), ['Carol']);
  });

  test('search + rating + sort combine, total reflects the filter', async () => {
    const res = await t.api().get('/api/feedback?search=dr.%20ali&rating=5&sort=oldest');
    assert.deepEqual(names(res), ['Alice']);
    assert.equal(res.body.total, 1);
  });

  test('LIKE wildcards in search are literal', async () => {
    assert.deepEqual(names(await t.api().get('/api/feedback?search=%25')), ['Carol'], '% matches only the literal percent');
    assert.deepEqual(names(await t.api().get('/api/feedback?search=_')), ['Dan'], '_ matches only the literal underscore');
    assert.equal((await t.api().get('/api/feedback?search=%5C')).body.total, 0, 'a lone backslash is safe');
  });

  test('paging returns slices and the full total', async () => {
    const p1 = await t.api().get('/api/feedback?limit=2&page=1');
    const p3 = await t.api().get('/api/feedback?limit=2&page=3');
    const p4 = await t.api().get('/api/feedback?limit=2&page=4');
    assert.deepEqual(names(p1), ['Eve', 'Dan']);
    assert.deepEqual(names(p3), ['Alice']);
    assert.deepEqual(names(p4), []);
    assert.equal(p4.body.total, 5);
  });

  test('empty rating/search params are ignored', async () => {
    const res = await t.api().get('/api/feedback?rating=&search=');
    assert.equal(res.body.total, 5);
  });

  const badQueries = [
    ['sort=random', 'sort'],
    ['sort=created_at;DROP TABLE feedback', 'sort'],
    ['rating=6', 'rating'],
    ['rating=1 OR 1=1', 'rating'],
    ['page=0', 'page'],
    ['page=-1', 'page'],
    ['page=abc', 'page'],
    ['limit=101', 'limit'],
    ['limit=0', 'limit'],
    [`search=${'a'.repeat(101)}`, 'search'],
  ];
  for (const [qs, field] of badQueries) {
    test(`400 for ${qs.slice(0, 40)}`, async () => {
      const res = await t.api().get(`/api/feedback?${qs}`);
      assert.equal(res.status, 400);
      assert.ok(res.body.error.fields[field]);
    });
  }

  test('SQL-injection-shaped search matches nothing and breaks nothing', async () => {
    for (const s of ["' OR '1'='1", "'; DROP TABLE feedback; --", "') UNION SELECT edit_token_hash FROM feedback --"]) {
      const res = await t.api().get('/api/feedback').query({ search: s });
      assert.equal(res.status, 200);
      assert.equal(res.body.total, 0);
    }
    assert.equal((await t.api().get('/api/feedback')).body.total, 5);
  });
});

describe('GET /api/feedback/stats', () => {
  test('zero state', async () => {
    const res = await t.api().get('/api/feedback/stats');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { total: 0, averageRating: 0 });
  });

  test('total and average rounded to 2 decimals', async () => {
    await create({ rating: 5 });
    await create({ rating: 4 });
    await create({ rating: 4 });
    const res = await t.api().get('/api/feedback/stats');
    assert.deepEqual(res.body, { total: 3, averageRating: 4.33 });
  });
});

describe('PUT /api/feedback/:id', () => {
  const update = validFeedback({ fullName: 'Updated Name', rating: 2, feedback: 'Changed my mind about this.' });

  test('owner with the edit token can update', async () => {
    const { body } = await create();
    const res = await t.api().put(`/api/feedback/${body.item.id}`).set('X-Edit-Token', body.editToken).send(update);
    assert.equal(res.status, 200);
    assert.equal(res.body.item.fullName, 'Updated Name');
    assert.equal(res.body.item.rating, 2);
    assert.ok(new Date(res.body.item.updatedAt) >= new Date(body.item.updatedAt));
  });

  test('401 with no token and no admin auth', async () => {
    const { body } = await create();
    const res = await t.api().put(`/api/feedback/${body.item.id}`).send(update);
    assert.equal(res.status, 401);
  });

  test('403 with a wrong token, and nothing changes', async () => {
    const { body } = await create();
    const res = await t.api().put(`/api/feedback/${body.item.id}`).set('X-Edit-Token', 'wrong-token').send(update);
    assert.equal(res.status, 403);
    const { rows } = await t.pool.query('SELECT full_name FROM feedback WHERE id = $1', [body.item.id]);
    assert.equal(rows[0].full_name, 'Ada Lovelace');
  });

  test("403 with another item's token", async () => {
    const a = await create();
    const b = await create();
    const res = await t.api().put(`/api/feedback/${a.body.item.id}`).set('X-Edit-Token', b.body.editToken).send(update);
    assert.equal(res.status, 403);
  });

  test('admin can update any item', async () => {
    const { body } = await create();
    const token = await t.adminToken();
    const res = await t.api().put(`/api/feedback/${body.item.id}`).set('Authorization', `Bearer ${token}`).send(update);
    assert.equal(res.status, 200);
  });

  test('401 for a forged or malformed admin token, even with a valid edit token', async () => {
    const { body } = await create();
    for (const auth of ['Bearer not.a.jwt', 'Basic abc', 'Bearer']) {
      const res = await t.api().put(`/api/feedback/${body.item.id}`)
        .set('Authorization', auth).set('X-Edit-Token', body.editToken).send(update);
      assert.equal(res.status, 401, auth);
    }
  });

  test('401 for a JWT signed with another secret', async () => {
    const { body } = await create();
    const forged = require('jsonwebtoken').sign({ role: 'admin' }, 'some-other-secret-that-is-long-enough!!', { subject: 'admin' });
    const res = await t.api().put(`/api/feedback/${body.item.id}`).set('Authorization', `Bearer ${forged}`).send(update);
    assert.equal(res.status, 401);
  });

  test('401 for an expired admin JWT', async () => {
    const { body } = await create();
    const expired = require('jsonwebtoken').sign({ role: 'admin', exp: Math.floor(Date.now() / 1000) - 10 }, t.config.jwtSecret);
    const res = await t.api().put(`/api/feedback/${body.item.id}`).set('Authorization', `Bearer ${expired}`).send(update);
    assert.equal(res.status, 401);
  });

  test('404 for a missing id or a non-numeric id', async () => {
    const token = await t.adminToken();
    for (const id of ['99999', 'abc', "1' OR '1'='1", '1.5', '99999999999']) {
      const res = await t.api().put(`/api/feedback/${encodeURIComponent(id)}`).set('Authorization', `Bearer ${token}`).send(update);
      assert.equal(res.status, 404, id);
    }
  });

  test('400 for invalid fields, even when authorized', async () => {
    const { body } = await create();
    const res = await t.api().put(`/api/feedback/${body.item.id}`).set('X-Edit-Token', body.editToken).send({ ...update, rating: 9 });
    assert.equal(res.status, 400);
    assert.ok(res.body.error.fields.rating);
  });
});

describe('DELETE /api/feedback/:id', () => {
  test('owner with the edit token can delete', async () => {
    const { body } = await create();
    const res = await t.api().delete(`/api/feedback/${body.item.id}`).set('X-Edit-Token', body.editToken);
    assert.equal(res.status, 204);
    assert.equal((await t.api().get('/api/feedback')).body.total, 0);
  });

  test('401 without credentials, 403 with a wrong token; item survives', async () => {
    const { body } = await create();
    assert.equal((await t.api().delete(`/api/feedback/${body.item.id}`)).status, 401);
    assert.equal((await t.api().delete(`/api/feedback/${body.item.id}`).set('X-Edit-Token', 'nope')).status, 403);
    assert.equal((await t.api().get('/api/feedback')).body.total, 1);
  });

  test('admin can delete; second delete is 404', async () => {
    const { body } = await create();
    const token = await t.adminToken();
    const del = () => t.api().delete(`/api/feedback/${body.item.id}`).set('Authorization', `Bearer ${token}`);
    assert.equal((await del()).status, 204);
    assert.equal((await del()).status, 404);
  });
});
