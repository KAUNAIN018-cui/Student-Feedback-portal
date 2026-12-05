const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const { HttpError } = require('../errors');
const { signAdminToken } = require('../auth');

// Compared when the email is wrong, so a bad email costs the same bcrypt time as a bad password.
const DUMMY_HASH = bcrypt.hashSync('not-the-password', 12);

const sameText = (a, b) => {
  const x = crypto.createHash('sha256').update(a).digest();
  const y = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(x, y);
};

module.exports = function authRouter({ config, loginLimiter }) {
  const router = express.Router();

  router.post('/login', loginLimiter, async (req, res) => {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      throw new HttpError(400, 'Email and password are required', {
        ...(typeof email === 'string' && email.trim() ? {} : { email: 'Email is required' }),
        ...(typeof password === 'string' && password ? {} : { password: 'Password is required' }),
      });
    }
    const emailOk = sameText(email.trim().toLowerCase(), config.adminEmail);
    const passwordOk = await bcrypt.compare(password, emailOk ? config.adminPasswordHash : DUMMY_HASH);
    if (!emailOk || !passwordOk) throw new HttpError(401, 'Invalid email or password');
    res.json({ token: signAdminToken(config) });
  });

  return router;
};
