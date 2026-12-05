// Vercel entry point: the same Express app as server/index.js, run as a serverless function.
// Static pages in public/ are served by Vercel's CDN (see vercel.json); this handles /api/*.
// Migrations are not run here: apply them once with `npm run migrate` against the production DB.
const { Pool } = require('pg');
const { loadConfig } = require('../server/config');
const { createApp } = require('../server/app');

const config = loadConfig();
// shortcut: a small pool per function instance; fine behind Supabase's pooler, revisit under heavy load.
const pool = new Pool({ connectionString: config.databaseUrl, max: 3 });
pool.on('error', (err) => console.error('[db] idle client error:', err.message));

module.exports = createApp({ pool, config });
