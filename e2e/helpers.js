const { expect } = require('@playwright/test');

const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function feedbackData(overrides = {}) {
  const id = uid();
  return {
    fullName: `E2E Student ${id}`,
    courseName: `E2E Course ${id}`,
    instructorName: 'Dr. Playwright',
    rating: 4,
    feedback: `Automated end-to-end feedback ${id}, long enough to pass validation.`,
    ...overrides,
  };
}

/** Creates feedback through the API, as "someone else" (the token is not stored in the browser). */
async function createViaApi(request, overrides) {
  const data = feedbackData(overrides);
  const res = await request.post('/api/feedback', { data });
  expect(res.status()).toBe(201);
  const body = await res.json();
  return { data, item: body.item, editToken: body.editToken };
}

/** Fills and submits the feedback form on the home page. */
async function submitViaUi(page, overrides) {
  const data = feedbackData(overrides);
  await page.fill('#fullName', data.fullName);
  await page.fill('#courseName', data.courseName);
  await page.fill('#instructorName', data.instructorName);
  await page.selectOption('#rating', String(data.rating));
  await page.fill('#feedback', data.feedback);
  await page.locator('#feedback-form [type="submit"]').click();
  return data;
}

const card = (page, text) => page.locator('.feedback-card').filter({ hasText: text });

module.exports = { uid, feedbackData, createViaApi, submitViaUi, card };
