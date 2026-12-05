// Migration runner. Applies db/migrations/*.sql in filename order, once each,
// tracked in schema_migrations. Safe to run on every boot and from several
// instances at once (advisory lock).
//
//   From code:  const { migrate } = require('./db/migrate'); await migrate(pool);
//   CLI:        node db/migrate.js           (uses DATABASE_URL)
//               node db/migrate.js --seed    (also loads db/seed.sql; refused when NODE_ENV=production)
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');
const LOCK_ID = 727274001; // arbitrary constant for pg_advisory_lock

async function migrate(pool, log = console.log) {
  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_ID]);
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    const { rows } = await client.query('SELECT name FROM schema_migrations');
    const done = new Set(rows.map((r) => r.name));
    const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
    const applied = [];
    for (const file of files) {
      if (done.has(file)) continue;
      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
      try {
        await client.query('BEGIN');
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        err.message = `migration ${file} failed: ${err.message}`;
        throw err;
      }
      applied.push(file);
      log(`applied ${file}`);
    }
    if (!applied.length) log('migrations: up to date');
    return applied;
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_ID]).catch(() => {});
    client.release();
  }
}

async function seed(pool) {
  if (process.env.NODE_ENV === 'production') throw new Error('refusing to seed: NODE_ENV=production');
  await pool.query(fs.readFileSync(path.join(__dirname, 'seed.sql'), 'utf8'));
}

module.exports = { migrate, seed };

if (require.main === module) {
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL is not set');
    process.exit(1);
  }
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  migrate(pool)
    .then(async () => {
      if (process.argv.includes('--seed')) {
        await seed(pool);
        console.log('seeded db/seed.sql');
      }
    })
    .catch((err) => {
      console.error(err.message);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
