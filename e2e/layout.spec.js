const { test, expect } = require('@playwright/test');

for (const path of ['/', '/home.html', '/about.html', '/contact.html']) {
  test(`${path} renders without horizontal overflow or console errors`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });
}

test('mobile menu opens', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'hamburger is mobile only');
  await page.goto('/');
  await page.locator('.hamburger').click();
  await expect(page.locator('.nav-menu')).toHaveClass(/active/);
});
