import { test as plain } from '@playwright/test';
import { cspViolations, expect, test } from './fixtures.ts';

test('the home page answers 200 with the site title and the statement', async ({ page }) => {
  const response = await page.goto('/');
  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle(/^Shiva Thapa/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'I build software that works beyond the happy path.',
  );
});

test('the security headers from public/_headers are applied', async ({ request }) => {
  const response = await request.get('/');
  const headers = response.headers();
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
});

test('every response carries the built policy, the 404 page too', async ({ request }) => {
  for (const path of ['/', '/this-page-does-not-exist', '/feed.xml']) {
    const policy = (await request.get(path)).headers()['content-security-policy'] ?? '';
    const scriptSrc = /(?:^|; )script-src ([^;]*)/.exec(policy)?.[1] ?? '';
    expect(scriptSrc, path).toMatch(/^'self'( 'sha256-[\w+/]+=*')+$/);
    // One policy: a second rule's value would be joined on with a comma, and both enforced.
    expect(policy, path).not.toContain(',');
  }
});

// Without the shared fixture, which would fail this test for the refusal it provokes.
plain('the browser refuses an inline script the build did not hash', async ({ page }) => {
  const violations = cspViolations(page);
  await page.route('**/', async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(
      '</body>',
      '<script>document.title = "x"</script></body>',
    );
    await route.fulfill({ response, body });
  });
  await page.goto('/');
  await expect(page).toHaveTitle(/^Shiva Thapa/);
  expect(violations.join('\n')).toMatch(/inline script/i);
});

test('an unknown path gets the 404 page with a 404 status', async ({ page }) => {
  const response = await page.goto('/this-page-does-not-exist');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
});
