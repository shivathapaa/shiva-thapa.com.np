import { expect, test } from './fixtures.ts';
import { SITE_PAGES } from './site-pages.ts';

/**
 * Run by the no-javascript project (playwright.config.ts): every page reads and works with
 * JavaScript off. Nothing is laid out yet invisible, waiting for a script; no control
 * is shown that only a script could make work; and the menu and the links still take you places.
 * (axe needs scripts to run, so the accessibility check of these pages is in design.spec.ts.)
 */

for (const path of [...SITE_PAGES, '/_design', '/this-page-does-not-exist']) {
  test(`${path} reads in full, with no control that needs a script`, async ({ page }) => {
    // Scroll reveals are CSS and work without a script, but hold a figure below the fold
    // transparent until it scrolls in. Without motion, anything transparent is waiting.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(path);
    const unread = await page
      .locator('body *')
      .evaluateAll((elements) =>
        elements
          .filter(
            (element) =>
              [...element.childNodes].some(
                (node) =>
                  node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim() !== '',
              ) &&
              element.checkVisibility() &&
              !element.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
          )
          .map((element) => `<${element.localName}> "${element.textContent?.trim().slice(0, 40)}"`),
      );
    expect(unread, 'text laid out but transparent or invisible').toEqual([]);

    const dead = await page
      .locator(
        'button, select, input, textarea, [role="button"], [role="tab"], [role="switch"], [contenteditable]',
      )
      .evaluateAll((controls) =>
        controls
          .filter(
            (control) =>
              control.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
              // Answered by the browser: a popover, a command, or a radio CSS reads (:has()),
              // like the work filter (tested below).
              !control.matches('button[popovertarget], button[commandfor], input[data-css-only]') &&
              // The design specimen's samples show what a control looks like, and do nothing.
              !control.closest('[data-sample]'),
          )
          .map((control) => control.outerHTML.slice(0, 80)),
      );
    expect(dead, 'controls shown that only a script could make work').toEqual([]);
  });
}

test('the header links lead to their sections', async ({ page }) => {
  await page.goto('/');
  for (const name of ['Work', 'Products', 'Open Source', 'Writing', 'About']) {
    await page.getByRole('banner').getByRole('link', { name, exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(new URL(page.url()).pathname).toBe(
      `/${name === 'Open Source' ? 'open-source' : name.toLowerCase()}`,
    );
  }
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 360, height: 760 } });

  test('the menu still opens, without the theme and calendar switches', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Menu' }).click();
    const sheet = page.getByRole('dialog', { name: 'Menu' });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('link', { name: 'Writing' })).toBeVisible();
    for (const name of ['Theme', 'Calendar']) {
      await expect(sheet.getByRole('group', { name, includeHidden: true })).toBeHidden();
    }
  });
});

test('figures, code and dates read as they are, with no dead controls', async ({ page }) => {
  await page.goto('/open-source/aalekh');
  await expect(page.locator('[data-module-graph] .controls')).toBeHidden();
  await expect(page.locator('.edge.forbidden')).toBeHidden();
  await expect(page.locator('.expressive-code .copy').first()).toBeHidden();
  await expect(page.locator('main [data-calendar="ad"]').first()).toBeVisible();
  await page.goto('/_design');
  await expect(page.getByRole('tablist')).toHaveCount(0);
  await expect(page.locator('.tab-label', { hasText: /^Swift$/ })).toBeVisible();
});

test('the work filter narrows the list without a script', async ({ page }) => {
  await page.goto('/work');
  const work = page.getByRole('list', { name: 'Work' });
  await expect(work.getByRole('listitem')).toHaveCount(5);
  await page.getByRole('group', { name: 'Show' }).getByText('Field technology').click();
  await expect(work.getByRole('listitem')).toHaveCount(4);
  await expect(work.getByRole('listitem').filter({ hasText: 'Trip Turbo' })).toHaveCount(0);
  await page.getByRole('group', { name: 'Show' }).getByText('All', { exact: true }).click();
  await expect(work.getByRole('listitem')).toHaveCount(5);
});
