const express = require('express');
const { HttpError } = require('../errors');
const { feedbackInput, listQuery } = require('../validation');
const { hashToken, newEditToken, tokenMatches, isAdmin } = require('../auth');

// Queries follow db/queries.sql (the database session's reference SQL).
const COLUMNS = `id, full_name AS "fullName", course_name AS "courseName", instructor_name AS "instructorName",
  rating, feedback, created_at AS "createdAt", updated_at AS "updatedAt"`;
// Must stay identical to the expression of feedback_search_trgm_idx so the index applies.
const FILTER = `($1::text IS NULL OR (full_name || ' ' || course_name || ' ' || instructor_name || ' ' || feedback)
    ILIKE '%' || replace(replace(replace($1::text, '\\', '\\\\'), '%', '\\%'), '_', '\\_') || '%')
  AND ($2::smallint IS NULL OR rating = $2::smallint)`;

function parseId(raw) {
  if (!/^\d{1,9}$/.test(raw)) throw new HttpError(404, 'Feedback not found');
  return Number(raw);
}

module.exports = function feedbackRouter({ pool, config, writeLimiter }) {
  const router = express.Router();

  router.get('/', async (req, res) => {
    const q = listQuery(req.query);
    const filter = [q.search || null, q.rating];
    const [count, items] = await Promise.all([
      pool.query(`SELECT count(*)::int AS total FROM feedback WHERE ${FILTER}`, filter),
      pool.query(
        `SELECT ${COLUMNS} FROM feedback WHERE ${FILTER}
         ORDER BY
           CASE WHEN $3::text = 'rating-high' THEN rating END DESC,
           CASE WHEN $3::text = 'rating-low'  THEN rating END ASC,
           CASE WHEN $3::text = 'oldest' THEN created_at END ASC,
           CASE WHEN $3::text = 'oldest' THEN id END ASC,
           created_at DESC, id DESC
         LIMIT $4::int OFFSET $5::int`,
        [...filter, q.sort, q.limit, (q.page - 1) * q.limit],
      ),
    ]);
    res.json({ items: items.rows, total: count.rows[0].total });
  });

  router.get('/stats', async (req, res) => {
    const { rows } = await pool.query(
      `SELECT count(*)::int AS total, coalesce(round(avg(rating), 2), 0)::float8 AS "averageRating" FROM feedback`,
    );
    res.json(rows[0]);
  });

  router.post('/', writeLimiter, async (req, res) => {
    const f = feedbackInput(req);
    const editToken = newEditToken();
    const { rows } = await pool.query(
      `INSERT INTO feedback (full_name, course_name, instructor_name, rating, feedback, edit_token_hash)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${COLUMNS}`,
      [f.fullName, f.courseName, f.instructorName, f.rating, f.feedback, hashToken(editToken)],
    );
    res.status(201).json({ item: rows[0], editToken });
  });

  // Admin JWT wins; otherwise the X-Edit-Token must match this item's stored hash.
  async function authorize(req) {
    const admin = isAdmin(req, config);
    const token = req.get('x-edit-token');
    if (!admin && !token) throw new HttpError(401, 'Edit token or admin login required');
    const id = parseId(req.params.id);
    const { rows } = await pool.query('SELECT edit_token_hash FROM feedback WHERE id = $1', [id]);
    if (!rows.length) throw new HttpError(404, 'Feedback not found');
    if (!admin && !tokenMatches(token, rows[0].edit_token_hash)) {
      throw new HttpError(403, 'Edit token does not match this feedback');
    }
    return id;
  }

  router.put('/:id', writeLimiter, async (req, res) => {
    const id = await authorize(req);
    const f = feedbackInput(req);
    const { rows } = await pool.query(
      `UPDATE feedback SET full_name = $2, course_name = $3, instructor_name = $4, rating = $5, feedback = $6
       WHERE id = $1 RETURNING ${COLUMNS}`,
      [id, f.fullName, f.courseName, f.instructorName, f.rating, f.feedback],
    );
    if (!rows.length) throw new HttpError(404, 'Feedback not found');
    res.json({ item: rows[0] });
  });

  router.delete('/:id', writeLimiter, async (req, res) => {
    const id = await authorize(req);
    await pool.query('DELETE FROM feedback WHERE id = $1', [id]);
    res.status(204).end();
  });

  return router;
};
