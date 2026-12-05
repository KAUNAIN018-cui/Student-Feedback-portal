// Starts the real app for e2e runs, with rate limiting off: the suite makes far more than
// the 20 writes / 15 min a single IP is allowed. Production uses `npm start` (server/index.js).
const { Pool } = require('pg');
const { loadConfig } = require('../server/config');
const { createApp } = require('../server/app');
const { migrate } = require('../db/migrate');

(async () => {
  const config = loadConfig();
  const pool = new Pool({ connectionString: config.databaseUrl });
  await migrate(pool);
  createApp({ pool, config, rateLimit: false }).listen(config.port, () =>
    console.log(`e2e server on port ${config.port}`),
  );
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
