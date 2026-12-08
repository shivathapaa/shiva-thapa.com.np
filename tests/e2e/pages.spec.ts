import { expect, test } from './fixtures.ts';
import { SITE_PAGES } from './site-pages.ts';

test.describe('links', () => {
  test('every link inside the site leads to a page that exists', async ({ page, request }) => {
    const targets = new Map<string, string>();
    for (const path of SITE_PAGES) {
      await page.goto(path);
      const hrefs = await page
        .locator('a[href^="/"]')
        .evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''));
      for (const href of hrefs) targets.set(href.split('#')[0] || '/', path);
    }
    const missing: string[] = [];
    for (const [target, from] of targets) {
      const response = await request.get(target, { maxRedirects: 0 });
      if (response.status() !== 200) missing.push(`${target} (${response.status()}, from ${from})`);
    }
    expect(missing).toEqual([]);
  });

  test('every link to a place on the same page finds it', async ({ page }) => {
    const broken: string[] = [];
    for (const path of SITE_PAGES) {
      await page.goto(path);
      const ids = await page
        .locator('a[href^="#"]')
        .evaluateAll((links) => links.map((link) => link.getAttribute('href')?.slice(1) ?? ''));
      for (const id of ids) {
        if ((await page.locator(`[id="${id}"]`).count()) !== 1) broken.push(`${path}#${id}`);
      }
    }
    expect(broken).toEqual([]);
  });
});

test.describe('writing', () => {
  test('articles published elsewhere link straight to them, marked as leaving', async ({
    page,
  }) => {
    await page.goto('/writing');
    const article = page.getByRole('link', { name: /^The 7% You Can’t Share/ });
    await expect(article).toHaveAttribute('href', /^https:\/\/(medium\.com|dev\.to)\//);
    await expect(article.locator('xpath=ancestor::li[1]')).toContainText('↗');
  });

  test('a series lists its parts in reading order', async ({ page }) => {
    await page.goto('/writing/series/production-compose-multiplatform');
    const numbers = await page.locator('main li .number').allTextContents();
    expect(numbers).toEqual(['01', '02', '03', '04', '05']);
  });
});

test('a row without a page of its own is plain text, not a link', async ({ page }) => {
  await page.goto('/archive');
  const row = page.locator('li', { hasText: 'Waste detection and recognition' });
  await expect(row.getByRole('link')).toHaveCount(0);
});

test('the smaller field apps share a page, and their rows lead to their sections', async ({
  page,
}) => {
  await page.goto('/work');
  const sections = [
    ['GeoKrishi PGS', 'geokrishi-pgs'],
    ['Livelihood-restoration survey', 'lrp-data-collection'],
    ['The Green Intelligence', 'green-intelligence'],
  ] as const;
  for (const [title, id] of sections) {
    await expect(page.getByRole('link', { name: title, exact: true })).toHaveAttribute(
      'href',
      `/work/field-apps#${id}`,
    );
  }
  await page.getByRole('link', { name: 'Livelihood-restoration survey', exact: true }).click();
  await expect(page).toHaveURL(/\/work\/field-apps#lrp-data-collection$/);
  const heading = page.getByRole('heading', { level: 2, name: 'Livelihood-restoration survey' });
  await expect(heading).toBeInViewport();
  await expect(page.locator('.article-body').getByRole('heading', { level: 2 })).toHaveText(
    sections.map(([title]) => title),
  );
});

test('Copy address puts my email on the clipboard, and says so', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  for (const path of ['/contact', '/']) {
    await page.goto(path);
    const address = await page.locator('main a[href^="mailto:"]').first().textContent();
    await page.evaluate(() => navigator.clipboard.writeText(''));
    await page.getByRole('button', { name: 'Copy address' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Copied' })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(address?.trim());
  }
});

test('the CV has a Print button that stays off the printed page', async ({ page }) => {
  await page.goto('/cv');
  const print = page.getByRole('button', { name: 'Print or save as PDF' });
  await expect(print).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(print).toBeHidden();
});
