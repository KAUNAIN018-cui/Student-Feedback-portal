const REQUIRED = ['DATABASE_URL', 'JWT_SECRET', 'ADMIN_EMAIL', 'ADMIN_PASSWORD_HASH', 'CORS_ORIGIN'];

function loadConfig(env = process.env) {
  const missing = REQUIRED.filter((name) => !env[name] || !env[name].trim());
  if (missing.length) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}. See .env.example.`);
  }
  if (env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must be at least 32 characters.');
  if (!/^\$2[aby]\$\d{2}\$.{53}$/.test(env.ADMIN_PASSWORD_HASH)) {
    throw new Error('ADMIN_PASSWORD_HASH must be a bcrypt hash. See .env.example for how to make one.');
  }
  return {
    databaseUrl: env.DATABASE_URL,
    jwtSecret: env.JWT_SECRET,
    adminEmail: env.ADMIN_EMAIL.trim().toLowerCase(),
    adminPasswordHash: env.ADMIN_PASSWORD_HASH,
    corsOrigin: env.CORS_ORIGIN.split(',').map((o) => o.trim()),
    port: Number(env.PORT) || 3000,
    isProduction: env.NODE_ENV === 'production',
  };
}

module.exports = { loadConfig };
