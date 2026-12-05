const { Pool } = require('pg');
const { loadConfig } = require('./config');
const { createApp } = require('./app');
const { migrate } = require('../db/migrate');

async function main() {
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    console.error(`Startup failed: ${err.message}`);
    process.exit(1);
  }

  const pool = new Pool({ connectionString: config.databaseUrl, max: 10 });
  pool.on('error', (err) => console.error('[db] idle client error:', err.message));

  try {
    await migrate(pool);
  } catch (err) {
    console.error(`Startup failed: could not run database migrations: ${err.message}`);
    process.exit(1);
  }

  const server = createApp({ pool, config }).listen(config.port, () => {
    console.log(`Student Feedback Portal listening on port ${config.port}`);
  });

  const shutdown = () => server.close(() => pool.end().then(() => process.exit(0)));
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main();
