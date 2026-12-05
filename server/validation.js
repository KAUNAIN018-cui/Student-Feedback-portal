const { HttpError } = require('./errors');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/; // same rule as public/js/script.js
const PHONE_RE = /^[+\d][\d\s().-]{5,29}$/;
const SUBJECTS = ['general', 'support', 'feedback', 'partnership', 'bug', 'feature', 'other'];
const SORTS = ['newest', 'oldest', 'rating-high', 'rating-low'];

function fail(fields) {
  if (Object.keys(fields).length) throw new HttpError(400, 'Validation failed', fields);
}

function text(body, key, label, min, max, fields) {
  const raw = body[key];
  if (raw === undefined || raw === null || (typeof raw === 'string' && !raw.trim())) {
    fields[key] = `${label} is required`;
    return undefined;
  }
  if (typeof raw !== 'string') {
    fields[key] = `${label} must be text`;
    return undefined;
  }
  const value = raw.trim();
  if (value.length < min) fields[key] = `${label} must be at least ${min} characters`;
  else if (value.length > max) fields[key] = `${label} must be at most ${max} characters`;
  return value;
}

function intInRange(raw, min, max) {
  const s = typeof raw === 'number' ? String(raw) : raw;
  if (typeof s !== 'string' || !/^\d+$/.test(s)) return null;
  const n = Number(s);
  return n >= min && n <= max ? n : null;
}

function body(req) {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    throw new HttpError(400, 'Request body must be a JSON object');
  }
  return req.body;
}

function feedbackInput(req) {
  const b = body(req);
  const fields = {};
  const out = {
    fullName: text(b, 'fullName', 'Full Name', 2, 100, fields),
    courseName: text(b, 'courseName', 'Course Name', 1, 150, fields),
    instructorName: text(b, 'instructorName', 'Instructor Name', 1, 100, fields),
    feedback: text(b, 'feedback', 'Feedback', 10, 1000, fields),
    rating: intInRange(b.rating, 1, 5),
  };
  if (out.rating === null) fields.rating = 'Rating must be a whole number from 1 to 5';
  fail(fields);
  return out;
}

function contactInput(req) {
  const b = body(req);
  const fields = {};
  const out = {
    firstName: text(b, 'firstName', 'First Name', 1, 100, fields),
    lastName: text(b, 'lastName', 'Last Name', 1, 100, fields),
    email: text(b, 'email', 'Email Address', 3, 254, fields),
    subject: b.subject,
    message: text(b, 'message', 'Message', 10, 1000, fields),
    phone: null,
    newsletter: b.newsletter === undefined ? false : b.newsletter,
  };
  if (out.email && !fields.email && !EMAIL_RE.test(out.email)) fields.email = 'Please enter a valid email address';
  if (!SUBJECTS.includes(out.subject)) fields.subject = `Subject must be one of: ${SUBJECTS.join(', ')}`;
  if (typeof out.newsletter !== 'boolean') fields.newsletter = 'Newsletter must be true or false';
  if (b.phone !== undefined && b.phone !== null && b.phone !== '') {
    if (typeof b.phone !== 'string' || !PHONE_RE.test(b.phone.trim())) fields.phone = 'Please enter a valid phone number';
    else out.phone = b.phone.trim();
  }
  fail(fields);
  return out;
}

function listQuery(query) {
  const fields = {};
  const one = (v) => (Array.isArray(v) ? v[0] : v);
  const search = one(query.search) ?? '';
  const rating = one(query.rating) ?? '';
  const sort = one(query.sort) || 'newest';
  const out = {
    search: typeof search === 'string' ? search.trim() : '',
    rating: rating === '' ? null : intInRange(rating, 1, 5),
    sort,
    page: query.page === undefined ? 1 : intInRange(one(query.page), 1, 100000),
    limit: query.limit === undefined ? 10 : intInRange(one(query.limit), 1, 100),
  };
  if (out.search.length > 100) fields.search = 'Search must be at most 100 characters';
  if (rating !== '' && out.rating === null) fields.rating = 'Rating must be a whole number from 1 to 5';
  if (!SORTS.includes(sort)) fields.sort = `Sort must be one of: ${SORTS.join(', ')}`;
  if (out.page === null) fields.page = 'Page must be a positive whole number';
  if (out.limit === null) fields.limit = 'Limit must be a whole number from 1 to 100';
  fail(fields);
  return out;
}

module.exports = { feedbackInput, contactInput, listQuery };
