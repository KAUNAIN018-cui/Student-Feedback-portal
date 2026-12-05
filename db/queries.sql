-- Reference SQL for every API contract endpoint, tested against Postgres 16
-- (see db/README.md). Use with node-postgres as parameterized queries ($1, $2, ...);
-- never concatenate user input into SQL.
-- Columns are aliased to the API's camelCase names so rows can be returned as-is.
-- Edit tokens: the backend hashes the raw token in Node before it reaches SQL:
--   crypto.createHash('sha256').update(token).digest('hex')

-- name: feedback_list_count
-- GET /api/feedback -> total.  $1 search text or NULL, $2 rating 1-5 or NULL
SELECT count(*)::int AS total
FROM feedback
WHERE ($1::text IS NULL OR (full_name || ' ' || course_name || ' ' || instructor_name || ' ' || feedback)
        ILIKE '%' || replace(replace(replace($1::text, '\', '\\'), '%', '\%'), '_', '\_') || '%')
  AND ($2::smallint IS NULL OR rating = $2::smallint);

-- name: feedback_list_items
-- GET /api/feedback -> items.  $1 search or NULL, $2 rating or NULL,
-- $3 sort: 'newest' | 'oldest' | 'rating-high' | 'rating-low' (anything else sorts newest),
-- $4 limit, $5 offset = (page - 1) * limit
-- shortcut: CASE-based ORDER BY keeps sort fully parameterized but can't use the created_at index; fine for thousands of rows, switch to a whitelisted ORDER BY string if the table grows large.
SELECT id, full_name AS "fullName", course_name AS "courseName", instructor_name AS "instructorName",
       rating, feedback, created_at AS "createdAt", updated_at AS "updatedAt"
FROM feedback
WHERE ($1::text IS NULL OR (full_name || ' ' || course_name || ' ' || instructor_name || ' ' || feedback)
        ILIKE '%' || replace(replace(replace($1::text, '\', '\\'), '%', '\%'), '_', '\_') || '%')
  AND ($2::smallint IS NULL OR rating = $2::smallint)
ORDER BY
  CASE WHEN $3::text = 'rating-high' THEN rating END DESC,
  CASE WHEN $3::text = 'rating-low'  THEN rating END ASC,
  CASE WHEN $3::text = 'oldest' THEN created_at END ASC,
  CASE WHEN $3::text = 'oldest' THEN id END ASC,
  created_at DESC, id DESC
LIMIT $4::int OFFSET $5::int;

-- name: feedback_stats
-- GET /api/feedback/stats.  averageRating is 0 when there is no feedback.
SELECT count(*)::int AS total, coalesce(round(avg(rating), 2), 0)::float8 AS "averageRating"
FROM feedback;

-- name: feedback_insert
-- POST /api/feedback.  $1 fullName, $2 courseName, $3 instructorName, $4 rating, $5 feedback, $6 edit token SHA-256 hex
INSERT INTO feedback (full_name, course_name, instructor_name, rating, feedback, edit_token_hash)
VALUES ($1, $2, $3, $4, $5, $6)
RETURNING id, full_name AS "fullName", course_name AS "courseName", instructor_name AS "instructorName",
          rating, feedback, created_at AS "createdAt", updated_at AS "updatedAt";

-- name: feedback_update_with_token
-- PUT /api/feedback/:id with X-Edit-Token.  $1 id, $2..$6 as insert, $7 token hash.  0 rows -> run feedback_exists for 403 vs 404
UPDATE feedback
SET full_name = $2, course_name = $3, instructor_name = $4, rating = $5, feedback = $6
WHERE id = $1 AND edit_token_hash = $7
RETURNING id, full_name AS "fullName", course_name AS "courseName", instructor_name AS "instructorName",
          rating, feedback, created_at AS "createdAt", updated_at AS "updatedAt";

-- name: feedback_update_admin
-- PUT /api/feedback/:id with a valid admin JWT.  $1 id, $2..$6 as insert.  0 rows -> 404
UPDATE feedback
SET full_name = $2, course_name = $3, instructor_name = $4, rating = $5, feedback = $6
WHERE id = $1
RETURNING id, full_name AS "fullName", course_name AS "courseName", instructor_name AS "instructorName",
          rating, feedback, created_at AS "createdAt", updated_at AS "updatedAt";

-- name: feedback_delete_with_token
-- DELETE /api/feedback/:id with X-Edit-Token.  $1 id, $2 token hash.  0 rows -> run feedback_exists for 403 vs 404
DELETE FROM feedback WHERE id = $1 AND edit_token_hash = $2 RETURNING id;

-- name: feedback_delete_admin
-- DELETE /api/feedback/:id with a valid admin JWT.  $1 id.  0 rows -> 404
DELETE FROM feedback WHERE id = $1 RETURNING id;

-- name: feedback_exists
-- $1 id.  1 row -> the token was wrong (403); 0 rows -> not found (404)
SELECT 1 AS found FROM feedback WHERE id = $1;

-- name: contact_insert
-- POST /api/contact.  $1 firstName, $2 lastName, $3 email, $4 phone or NULL, $5 subject, $6 message, $7 newsletter
INSERT INTO contact_messages (first_name, last_name, email, phone, subject, message, newsletter)
VALUES ($1, $2, $3, $4, $5, $6, $7)
RETURNING id, created_at AS "createdAt";

-- name: contact_list
-- GET /api/contact (admin only), newest first
SELECT id, first_name AS "firstName", last_name AS "lastName", email, phone, subject, message,
       newsletter, created_at AS "createdAt"
FROM contact_messages
ORDER BY created_at DESC, id DESC;
