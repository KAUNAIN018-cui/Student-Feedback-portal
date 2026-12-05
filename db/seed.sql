-- ============================================================
-- LOCAL DEV SAMPLE DATA ONLY. NEVER RUN AGAINST PRODUCTION.
-- Run with: node db/migrate.js --seed   (refused when NODE_ENV=production)
-- Every seeded row is marked "(dev seed)" / @example.com and is
-- deleted and re-inserted on each run, so running it twice is safe.
-- Edit token for every seeded feedback row: dev-seed-token
-- ============================================================
BEGIN;

DELETE FROM feedback WHERE full_name LIKE '% (dev seed)';
DELETE FROM contact_messages WHERE email LIKE '%@example.com' AND last_name LIKE '% (dev seed)';

INSERT INTO feedback (full_name, course_name, instructor_name, rating, feedback, edit_token_hash, created_at, updated_at) VALUES
  ('Ayesha Khan (dev seed)',  'Web Technologies',       'Dr. Imran Ali',   5, 'Clear lectures and very practical labs on HTML, CSS and JavaScript.', encode(sha256('dev-seed-token'), 'hex'), now() - interval '5 days', now() - interval '5 days'),
  ('Bilal Ahmed (dev seed)',  'Database Systems',       'Prof. Sara Malik', 4, 'Good coverage of normalization; would like more SQL practice sessions.', encode(sha256('dev-seed-token'), 'hex'), now() - interval '4 days', now() - interval '4 days'),
  ('Hina Raza (dev seed)',    'Operating Systems',      'Dr. Usman Tariq', 3, 'Content is solid but the pace in the scheduling chapter was too fast.',   encode(sha256('dev-seed-token'), 'hex'), now() - interval '3 days', now() - interval '3 days'),
  ('Omar Farooq (dev seed)',  'Web Technologies',       'Dr. Imran Ali',   4, 'The Express.js assignment was the most useful part of the semester.',      encode(sha256('dev-seed-token'), 'hex'), now() - interval '2 days', now() - interval '2 days'),
  ('Zara Siddiqui (dev seed)','Computer Networks',      'Prof. Kamran Shah', 2, 'Slides were hard to follow and labs often started late.',               encode(sha256('dev-seed-token'), 'hex'), now() - interval '1 day', now() - interval '1 day');

INSERT INTO contact_messages (first_name, last_name, email, phone, subject, message, newsletter) VALUES
  ('Test', 'User (dev seed)', 'test.user@example.com', NULL, 'general', 'Sample contact message for local development.', true);

COMMIT;
