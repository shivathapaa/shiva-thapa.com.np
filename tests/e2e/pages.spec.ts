import type { Page } from '@playwright/test';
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
  await expect(page.getByRole('main').getByRole('heading', { level: 2 })).toHaveText(
    sections.map(([title]) => title),
  );
});

test.describe('the Field technology filter on /work', () => {
  const visibleRows = (page: Page) =>
    page
      .getByRole('list', { name: 'Work' })
      .locator(':scope > li')
      .evaluateAll((rows) =>
        rows
          .filter((row) => row.checkVisibility())
          .map((row) => row.textContent?.replaceAll(/\s+/g, ' ').trim().slice(0, 24)),
      );

  test('keeps the apps made for the field, with their numbers', async ({ page }) => {
    await page.goto('/work');
    const group = page.getByRole('group', { name: 'Show' });
    await expect(group.getByRole('radio', { name: 'All' })).toBeChecked();
    expect(await visibleRows(page)).toHaveLength(5);

    await group.getByText('Field technology').click();
    await expect(group.getByRole('radio', { name: 'Field technology' })).toBeChecked();
    expect(await visibleRows(page)).toEqual([
      '01 GeoKrishi Farm Led th',
      '02 GeoKrishi PGS A Parti',
      '03 Livelihood-restoratio',
      '05 The Green Intelligenc',
    ]);
    await expect(page.getByRole('listitem').filter({ hasText: 'Trip Turbo' })).toBeHidden();
    await expect(page.getByRole('list', { name: 'Work' }).getByRole('listitem')).toHaveCount(4);
  });

  test('is one stop on the keyboard, and arrows change it', async ({ page }) => {
    await page.goto('/work');
    const all = page.getByRole('radio', { name: 'All' });
    await all.focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('radio', { name: 'Field technology' })).toBeFocused();
    await expect(page.getByRole('radio', { name: 'Field technology' })).toBeChecked();
    expect(await visibleRows(page)).toHaveLength(4);
    // The ring is drawn round the choice, not left off.
    const ring = await page
      .locator('.option', { hasText: 'Field technology' })
      .evaluate((option) => getComputedStyle(option).outlineStyle);
    expect(ring).toBe('solid');
    await page.keyboard.press('ArrowLeft');
    await expect(all).toBeChecked();
    expect(await visibleRows(page)).toHaveLength(5);
  });
});
