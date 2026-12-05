const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const { rateLimit } = require('express-rate-limit');
const { notFound, errorHandler } = require('./errors');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');

function limiter(limit, enabled) {
  if (!enabled) return (req, res, next) => next();
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) => res.status(429).json({ error: { message: 'Too many requests, please try again later' } }),
  });
}

// options.rateLimit = false lets tests send many requests; production always limits.
function createApp({ pool, config, rateLimit: limitEnabled = true }) {
  const app = express();
  app.set('trust proxy', 1); // Render terminates TLS in one proxy hop; needed for per-client rate limits
  app.disable('x-powered-by');

  app.use(helmet());
  app.use('/api', cors({ origin: config.corsOrigin, allowedHeaders: ['Content-Type', 'Authorization', 'X-Edit-Token'] }));
  app.use('/api', express.json({ limit: '10kb' }));

  const deps = {
    pool,
    config,
    writeLimiter: limiter(20, limitEnabled),
    loginLimiter: limiter(10, limitEnabled),
  };

  app.get('/api/health', async (req, res) => {
    await pool.query('SELECT 1');
    res.json({ status: 'ok' });
  });
  app.use('/api/feedback', require('./routes/feedback')(deps));
  app.use('/api/contact', require('./routes/contact')(deps));
  app.use('/api/auth', require('./routes/auth')(deps));
  app.use('/api', notFound);

  // Only public/ is served; the repo root (server code, .env) never is.
  app.use(express.static(PUBLIC_DIR, { dotfiles: 'ignore' }));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
