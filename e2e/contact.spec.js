const { test, expect } = require('@playwright/test');
const { uid } = require('./helpers');

test('contact form submits to the API', async ({ page }) => {
  await page.goto('/contact.html');
  const tag = uid();
  await page.fill('#firstName', 'E2E');
  await page.fill('#lastName', `Tester ${tag}`);
  await page.fill('#email', `e2e+${tag}@example.com`);
  await page.selectOption('#subject', 'feedback');
  await page.fill('#message', `End-to-end contact message ${tag}, long enough to pass.`);

  const [res] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith('/api/contact') && r.request().method() === 'POST'),
    page.locator('#contact-form [type="submit"]').click(),
  ]);
  expect(res.status()).toBe(201);
  await expect(page.locator('#contact-alert-container')).not.toBeEmpty();
});

test('contact form rejects an invalid email', async ({ page }) => {
  await page.goto('/contact.html');
  await page.fill('#email', 'not-an-email');
  await page.locator('#email').blur();
  await page.locator('#contact-form [type="submit"]').click();
  await expect(page.locator('#email-error')).not.toBeEmpty();
});

test('contact list is admin-only on the API', async ({ request }) => {
  expect([401, 403]).toContain((await request.get('/api/contact')).status());
  const bad = await request.get('/api/contact', { headers: { Authorization: 'Bearer not.a.jwt' } });
  expect([401, 403]).toContain(bad.status());
});
