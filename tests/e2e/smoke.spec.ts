import { expect, test } from '@playwright/test';

test('the home page answers 200 with the site title and the motto', async ({ page }) => {
  const response = await page.goto('/');
  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle(/^Shiva Thapa/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'If I solve a problem twice, it becomes a library.',
  );
});

test('the security headers from public/_headers are applied', async ({ request }) => {
  const response = await request.get('/');
  const headers = response.headers();
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
});

test('an unknown path gets the 404 page with a 404 status', async ({ page }) => {
  const response = await page.goto('/this-page-does-not-exist');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
});
