const { test, expect } = require('@playwright/test');
const { createViaApi, submitViaUi, card, uid } = require('./helpers');

test.beforeEach(async ({ page }) => {
  page.on('dialog', (d) => d.accept()); // confirm() before delete, if the UI uses it
  await page.goto('/');
});

test('health endpoint is up', async ({ request }) => {
  const res = await request.get('/api/health');
  expect(res.ok()).toBeTruthy();
});

test('submit feedback and see it listed', async ({ page }) => {
  const data = await submitViaUi(page);
  await expect(card(page, data.courseName)).toBeVisible();
  await expect(card(page, data.courseName)).toContainText(data.fullName);

  await page.reload(); // it came from the server, not just the DOM
  await expect(card(page, data.courseName)).toBeVisible();
});

test('form validation blocks a too-short feedback', async ({ page, request }) => {
  const before = (await (await request.get('/api/feedback/stats')).json()).total;
  await submitViaUi(page, { feedback: 'short' });
  await expect(page.locator('#feedback-error')).not.toBeEmpty();
  const after = (await (await request.get('/api/feedback/stats')).json()).total;
  expect(after).toBe(before);
});

test('search finds feedback by course name', async ({ page, request }) => {
  const tag = uid();
  const a = await createViaApi(request, { courseName: `Searchable ${tag}` });
  const b = await createViaApi(request);
  await page.reload();
  await page.fill('#search-feedback', tag);
  await expect(card(page, a.data.courseName)).toBeVisible();
  await expect(card(page, b.data.courseName)).toHaveCount(0);
});

test('rating filter shows only that rating', async ({ page, request }) => {
  const tag = uid();
  await createViaApi(request, { courseName: `Filter ${tag} one`, rating: 1 });
  await createViaApi(request, { courseName: `Filter ${tag} five`, rating: 5 });
  await page.reload();
  await page.fill('#search-feedback', tag);
  await page.selectOption('#rating-filter', '5');
  await expect(card(page, `Filter ${tag} five`)).toBeVisible();
  await expect(card(page, `Filter ${tag} one`)).toHaveCount(0);
});

test('sort by rating high and low', async ({ page, request }) => {
  const tag = uid();
  await createViaApi(request, { courseName: `Sort ${tag} low`, rating: 2 });
  await createViaApi(request, { courseName: `Sort ${tag} high`, rating: 5 });
  await page.reload();
  await page.fill('#search-feedback', tag);
  const cards = page.locator('.feedback-card');

  await page.selectOption('#sort-feedback', 'rating-high');
  await expect(cards.first()).toContainText(`Sort ${tag} high`);
  await page.selectOption('#sort-feedback', 'rating-low');
  await expect(cards.first()).toContainText(`Sort ${tag} low`);
});

test('edit and delete my own feedback', async ({ page }) => {
  const data = await submitViaUi(page);
  const mine = card(page, data.courseName);
  await expect(mine).toBeVisible();

  await mine.locator('.btn-edit').click();
  await expect(page.locator('#edit-modal')).toBeVisible();
  await page.fill('#edit-feedback', 'Edited by the end-to-end test, still long enough.');
  await page.selectOption('#edit-rating', '2');
  await page.locator('#edit-form [type="submit"]').click();
  await expect(mine).toContainText('Edited by the end-to-end test');
  await expect(mine).toContainText('2/5');

  await mine.locator('.btn-delete').click();
  await expect(mine).toHaveCount(0);
  await page.reload();
  await expect(card(page, data.courseName)).toHaveCount(0);
});

test("cannot edit or delete someone else's feedback", async ({ page, request }) => {
  const other = await createViaApi(request);
  await page.reload();
  const theirs = card(page, other.data.courseName);
  await expect(theirs).toBeVisible();
  await expect(theirs.locator('.btn-edit:visible')).toHaveCount(0);
  await expect(theirs.locator('.btn-delete:visible')).toHaveCount(0);

  // The API enforces it too, not only the UI.
  const url = `/api/feedback/${other.item.id}`;
  const update = { ...other.data, feedback: 'Hijacked feedback text, should be rejected.' };
  expect([401, 403]).toContain((await request.put(url, { data: update })).status());
  expect([401, 403]).toContain(
    (await request.put(url, { data: update, headers: { 'X-Edit-Token': 'wrong-token' } })).status(),
  );
  expect([401, 403]).toContain((await request.delete(url)).status());

  // The real token still works.
  const ok = await request.delete(url, { headers: { 'X-Edit-Token': other.editToken } });
  expect(ok.status()).toBeLessThan(300);
});

test('favorites persist in the browser', async ({ page, request }) => {
  const other = await createViaApi(request);
  await page.reload();
  const target = card(page, other.data.courseName);
  await target.locator('.btn-favorite').click();
  await expect(target.locator('.btn-favorite')).toHaveClass(/favorited/);

  await page.reload();
  await expect(card(page, other.data.courseName).locator('.btn-favorite')).toHaveClass(/favorited/);
});

test('user text is rendered as text, not HTML', async ({ page, request }) => {
  const other = await createViaApi(request, {
    feedback: '<img src=x onerror="window.__xss=1"> plain text after the tag',
  });
  await page.reload();
  await expect(card(page, other.data.courseName)).toContainText('<img src=x');
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
});
