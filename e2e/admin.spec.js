const { test, expect } = require('@playwright/test');
const { uid } = require('./helpers');

// Credentials of the admin configured on the server (ADMIN_EMAIL / ADMIN_PASSWORD_HASH).
const email = process.env.E2E_ADMIN_EMAIL;
const password = process.env.E2E_ADMIN_PASSWORD;

test.describe('admin', () => {
  test.skip(!email || !password, 'set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD');

  test('wrong password is rejected', async ({ request }) => {
    const res = await request.post('/api/auth/login', { data: { email, password: 'wrong-password' } });
    expect(res.status()).toBe(401);
  });

  test('admin logs in and sees contact messages', async ({ page, request }) => {
    const tag = uid();
    const sent = await request.post('/api/contact', {
      data: {
        firstName: 'Admin',
        lastName: `Check ${tag}`,
        email: `admin-check+${tag}@example.com`,
        subject: 'support',
        message: `Message for the admin list ${tag}.`,
        newsletter: false,
      },
    });
    expect(sent.status()).toBe(201);

    await page.goto('/admin.html');
    await page.getByLabel(/email/i).fill(email);
    await page.getByLabel(/password/i).fill(password);
    await page.getByRole('button', { name: /log ?in|sign ?in/i }).click();
    await expect(page.getByText(`Message for the admin list ${tag}.`)).toBeVisible();
  });

  test('admin token can delete any feedback', async ({ request }) => {
    const { token } = await (await request.post('/api/auth/login', { data: { email, password } })).json();
    const created = await (
      await request.post('/api/feedback', {
        data: {
          fullName: 'Admin Target',
          courseName: `Admin ${uid()}`,
          instructorName: 'Dr. Admin',
          rating: 3,
          feedback: 'Feedback the admin will remove in this test.',
        },
      })
    ).json();
    const res = await request.delete(`/api/feedback/${created.item.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status()).toBeLessThan(300);
  });
});
