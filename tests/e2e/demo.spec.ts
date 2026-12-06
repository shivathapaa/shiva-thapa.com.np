import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures.ts';

/**
 * A demo loaded on request (DatePickerDemo): nothing of it downloads until a reader asks, it then
 * works with a pointer and reads back what was picked, and it passes axe as loaded. The size its
 * button states is checked by byteBudgets; without JavaScript, its button is hidden (the
 * no-javascript project).
 */

const PAGE = '/open-source/nepali-date-picker';
const CHUNK = /\/_astro\/nepali-date-picker\.[\w-]+\.js$/;

test('the live picker downloads nothing until asked, then picks a day', async ({ page }) => {
  const requested: string[] = [];
  page.on('request', (request) => {
    if (CHUNK.test(new URL(request.url()).pathname)) requested.push(request.url());
  });
  await page.goto(PAGE);
  const button = page.getByRole('button', { name: /^Load the live picker \(under \d+ KB\)$/ });
  await button.scrollIntoViewIfNeeded();
  expect(requested).toEqual([]);

  await button.click();
  const picker = page.locator('nepali-date-picker');
  await expect(picker).toBeVisible();
  expect(requested).toHaveLength(1);
  await expect(button).toHaveCount(0);

  await picker
    .getByRole('gridcell')
    .filter({ hasText: /^\s*10\s*$/ })
    .first()
    .click();
  await expect(page.locator('[data-picked]')).toHaveText(
    /^\w+day, \w+ 10, \d{4} BS is \w+ \d{1,2}, \d{4} AD\.$/,
  );
});

test('the loaded picker passes axe', async ({ page }) => {
  await page.goto(PAGE);
  await page.getByRole('button', { name: /^Load the live picker/ }).click();
  const picker = page.locator('nepali-date-picker');
  await picker
    .getByRole('gridcell')
    .filter({ hasText: /^\s*10\s*$/ })
    .first()
    .click();
  // Until the library keeps a selected day's background under the pointer, hovering that day
  // hides its number; this measures the picker at rest.
  await page.mouse.move(0, 0);
  const { violations } = await new AxeBuilder({ page })
    .include('[data-date-picker-demo]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(violations.map(({ id }) => id)).toEqual([]);
});
