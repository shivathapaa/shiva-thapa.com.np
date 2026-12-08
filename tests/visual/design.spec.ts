import { expect, test } from '@playwright/test';

/**
 * Visual baselines of the design system. Update them on purpose, after a design change:
 *   pnpm exec playwright test --project=visual --update-snapshots
 * The footer is left out: it carries the build commit.
 */

const VIEWS = [
  { name: 'wide', width: 1280, height: 900 },
  { name: 'narrow', width: 360, height: 760 },
] as const;

for (const colorScheme of ['light', 'dark'] as const) {
  for (const view of VIEWS) {
    test(`specimen, first screen, ${colorScheme}, ${view.name}`, async ({ page }) => {
      await page.setViewportSize(view);
      await page.emulateMedia({ colorScheme });
      await page.goto('/_design');
      await page.evaluate(() => document.fonts.ready);
      await expect(page).toHaveScreenshot(`specimen-top-${colorScheme}-${view.name}.png`);
    });
  }
}

const PARTS = [
  ['index', '.index'],
  ['article', '.article-layout'],
  ['house-colour', '.room >> nth=0'],
  ['nadira-room', '.room >> nth=1'],
  ['tallyo-room', '.room >> nth=2'],
  ['code', '.code-tabs:has-text("Greeting.kt")'],
  ['store-links', '.store-samples'],
  ['install', '.code-tabs:has-text("Nepali-Date-Picker-SPM")'],
  ['dates', 'table.dates'],
  ['diagram', '.diagram-block:has-text("A sample module graph")'],
  ['evidence', 'section.evidence'],
] as const;

for (const [name, selector] of PARTS) {
  test(`specimen part: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/_design');
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator(selector)).toHaveScreenshot(`part-${name}.png`);
  });
}

test('menu sheet, narrow', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(page).toHaveScreenshot('menu-narrow.png');
});
