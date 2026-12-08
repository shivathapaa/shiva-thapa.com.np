import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { SITE_PAGES } from './site-pages.ts';

/**
 * Run by the reduced-motion project (playwright.config.ts), whose reader asks for less motion:
 * then nothing on the site moves at all, as a page loads, scrolls, or answers the pointer.
 * Animation lives only under `prefers-reduced-motion: no-preference` (motionSafety).
 */

/** Every animation and transition on the page, running or holding, by what it animates. */
const animations = (page: Page) =>
  page.evaluate(() =>
    document.getAnimations().map((animation) => {
      if (animation instanceof CSSAnimation) return `animation ${animation.animationName}`;
      if (animation instanceof CSSTransition) return `transition ${animation.transitionProperty}`;
      return 'a script animation';
    }),
  );

for (const path of [...SITE_PAGES, '/_design', '/this-page-does-not-exist']) {
  test(`nothing moves on ${path} as it loads, scrolls, or is pointed at`, async ({ page }) => {
    await page.goto(path);
    expect(await animations(page)).toEqual([]);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    expect(await animations(page)).toEqual([]);
    await page.locator('main a[href]').first().hover();
    expect(await animations(page)).toEqual([]);
  });
}

test('the live picker, once loaded, moves nothing either', async ({ page }) => {
  await page.goto('/open-source/nepali-date-picker');
  await page.getByRole('button', { name: /^Load the live picker/ }).click();
  const picker = page.locator('nepali-date-picker');
  await picker
    .getByRole('gridcell')
    .filter({ hasText: /^\s*10\s*$/ })
    .first()
    .click();
  await picker.getByRole('button', { name: 'Next month' }).click();
  expect(await animations(page)).toEqual([]);
});

test('nothing animates, even when a reader acts', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Display' }).click();
  await page.getByRole('button', { name: 'BS (Bikram Sambat)' }).click();
  expect(await animations(page)).toEqual([]);
  await page.goto('/open-source/aalekh');
  await page.getByRole('button', { name: 'Add a forbidden dependency' }).click();
  await page.getByLabel('Highlight what a module depends on').selectOption({ label: 'app' });
  await page.locator('.expressive-code .copy button').first().click();
  expect(await animations(page)).toEqual([]);
});
