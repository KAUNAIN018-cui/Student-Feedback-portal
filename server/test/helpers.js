// Test harness: every test file gets its own throwaway schema in the database at
// TEST_DATABASE_URL (or DATABASE_URL), so tests never touch existing dev data.
const crypto = require('crypto');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const { createApp } = require('../app');
const { loadConfig } = require('../config');
const { migrate } = require('../../db/migrate');

const ADMIN_EMAIL = 'admin@test.local';
const ADMIN_PASSWORD = 'correct horse battery staple';

async function setup({ rateLimit = false } = {}) {
  const url = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
  if (!url) throw new Error('Set TEST_DATABASE_URL or DATABASE_URL to a Postgres database to run the API tests.');
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing to run tests with NODE_ENV=production');

  const schema = `test_${process.pid}_${crypto.randomBytes(4).toString('hex')}`;
  const admin = new Pool({ connectionString: url, max: 1 });
  await admin.query(`CREATE SCHEMA ${schema}`);
  const pool = new Pool({ connectionString: url, options: `-c search_path=${schema},public` });
  await migrate(pool, () => {});

  const config = loadConfig({
    DATABASE_URL: url,
    JWT_SECRET: crypto.randomBytes(32).toString('hex'),
    ADMIN_EMAIL,
    ADMIN_PASSWORD_HASH: bcrypt.hashSync(ADMIN_PASSWORD, 4),
    CORS_ORIGIN: 'http://allowed.test',
  });
  const app = createApp({ pool, config, rateLimit });

  return {
    app,
    api: () => request(app),
    pool,
    config,
    async adminToken() {
      const res = await request(app).post('/api/auth/login').send({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
      return res.body.token;
    },
    async reset() {
      await pool.query('TRUNCATE feedback, contact_messages RESTART IDENTITY');
    },
    async teardown() {
      await pool.end();
      await admin.query(`DROP SCHEMA ${schema} CASCADE`);
      await admin.end();
    },
  };
}

const validFeedback = (over = {}) => ({
  fullName: 'Ada Lovelace',
  courseName: 'Web Technologies',
  instructorName: 'Dr. Babbage',
  rating: 5,
  feedback: 'Excellent course with very clear explanations.',
  ...over,
});

const validContact = (over = {}) => ({
  firstName: 'Grace',
  lastName: 'Hopper',
  email: 'grace@example.com',
  phone: '+1 555 123 4567',
  subject: 'support',
  message: 'The submit button does not respond on mobile.',
  newsletter: true,
  ...over,
});

module.exports = { setup, validFeedback, validContact, ADMIN_EMAIL, ADMIN_PASSWORD };
