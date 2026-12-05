const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { HttpError } = require('./errors');

const TOKEN_TTL = '1h';

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');
const newEditToken = () => crypto.randomBytes(32).toString('base64url');

function tokenMatches(token, storedHash) {
  const a = Buffer.from(hashToken(token), 'hex');
  const b = Buffer.from(storedHash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function signAdminToken(config) {
  return jwt.sign({ role: 'admin' }, config.jwtSecret, { subject: 'admin', expiresIn: TOKEN_TTL, algorithm: 'HS256' });
}

// Returns true for a valid admin bearer token, false when there is no Authorization header.
// A header that is present but invalid is an error, not a silent fallback to other auth.
function isAdmin(req, config) {
  const header = req.get('authorization');
  if (!header) return false;
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) throw new HttpError(401, 'Invalid Authorization header');
  try {
    const payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
    if (payload.role !== 'admin') throw new Error('not admin');
    return true;
  } catch {
    throw new HttpError(401, 'Invalid or expired token');
  }
}

const requireAdmin = (config) => (req, res, next) => {
  if (!isAdmin(req, config)) throw new HttpError(401, 'Authentication required');
  next();
};

module.exports = { hashToken, newEditToken, tokenMatches, signAdminToken, isAdmin, requireAdmin };
