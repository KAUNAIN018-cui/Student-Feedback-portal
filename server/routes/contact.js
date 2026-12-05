const express = require('express');
const { contactInput } = require('../validation');
const { requireAdmin } = require('../auth');

module.exports = function contactRouter({ pool, config, writeLimiter }) {
  const router = express.Router();

  router.post('/', writeLimiter, async (req, res) => {
    const c = contactInput(req);
    const { rows } = await pool.query(
      `INSERT INTO contact_messages (first_name, last_name, email, phone, subject, message, newsletter)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, created_at AS "createdAt"`,
      [c.firstName, c.lastName, c.email, c.phone, c.subject, c.message, c.newsletter],
    );
    res.status(201).json(rows[0]);
  });

  // shortcut: returns every message unpaged; add page/limit when the inbox grows past a few hundred.
  router.get('/', requireAdmin(config), async (req, res) => {
    const { rows } = await pool.query(
      `SELECT id, first_name AS "firstName", last_name AS "lastName", email, phone, subject, message,
              newsletter, created_at AS "createdAt"
       FROM contact_messages ORDER BY created_at DESC, id DESC`,
    );
    res.json(rows);
  });

  return router;
};
