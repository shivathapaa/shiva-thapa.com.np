import { expect, test, type Page } from '@playwright/test';

/** The CSS animations running or holding on the page, by keyframes name. */
const animationNames = (page: Page) =>
  page.evaluate(() =>
    document
      .getAnimations()
      .map((animation) => (animation instanceof CSSAnimation ? animation.animationName : ''))
      .filter((name) => name !== ''),
  );

const clipOf = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((element) => getComputedStyle(element).clipPath);

test.describe('motion', () => {
  test('the name plate draws in once a session', async ({ page }) => {
    await page.goto('/');
    expect(await animationNames(page)).toEqual(
      expect.arrayContaining(['plate-reveal', 'plate-settle']),
    );
    await page.goto('/work');
    await page.goto('/');
    expect((await animationNames(page)).filter((name) => name.startsWith('plate'))).toEqual([]);
  });

  test('a diagram draws its edges in as it scrolls into view', async ({ page }) => {
    await page.goto('/products/tallyo');
    await expect.poll(() => clipOf(page, 'figure .edges')).toBe('inset(0px 100% 0px 0px)');
    await page
      .locator('figure .canvas')
      .first()
      .evaluate((canvas) => canvas.scrollIntoView({ block: 'center' }));
    await expect.poll(() => clipOf(page, 'figure .edges')).not.toContain('100%');
  });

  // Whether the browser runs a given transition is its call (it skips slow ones); what the site
  // controls is the opt-in, which reduced motion withdraws. The naming is unit-tested.
  test('pages opt in to view transitions, unless the reader asks for less motion', async ({
    page,
  }) => {
    const optedIn = () =>
      page.evaluate(() => {
        const opts = (rules: CSSRuleList): boolean =>
          [...rules].some((rule) =>
            rule instanceof CSSMediaRule
              ? matchMedia(rule.conditionText).matches && opts(rule.cssRules)
              : rule.constructor.name === 'CSSViewTransitionRule' &&
                (rule as CSSRule & { navigation: string }).navigation === 'auto',
          );
        return [...document.styleSheets].some((sheet) => opts(sheet.cssRules));
      });
    await page.goto('/work');
    expect(await optedIn()).toBe(true);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await optedIn()).toBe(false);
  });
});

test.describe('calendar', () => {
  test('switching to Bikram Sambat flips every date, rolls them once, and is remembered', async ({
    page,
  }) => {
    await page.goto('/writing');
    const bs = page.getByRole('button', { name: 'BS (Bikram Sambat)' });
    const firstBs = page.locator('main [data-calendar="bs"]').first();
    await expect(firstBs).toBeHidden();
    await bs.click();
    await expect(bs).toHaveAttribute('aria-pressed', 'true');
    await expect(firstBs).toBeVisible();
    await expect(page.locator('main [data-calendar="ad"]').first()).toBeHidden();
    expect(await animationNames(page)).toContain('date-roll');

    // The next page opens in BS, evidence notes included, and nothing rolls as it loads.
    await page.goto('/products/tallyo');
    await expect(page.locator('section.evidence [data-calendar="bs"]').first()).toBeVisible();
    expect(await animationNames(page)).not.toContain('date-roll');
    await page.getByRole('button', { name: 'AD (Gregorian calendar)' }).click();
    await expect(page.locator('main [data-calendar="ad"]').first()).toBeVisible();
  });
});

test.describe('code tabs', () => {
  test('arrow keys, Home and End move between tabs, and only the chosen one shows', async ({
    page,
  }) => {
    await page.goto('/_design');
    const set = page.getByRole('tablist', { name: 'Code' });
    const kotlin = set.getByRole('tab', { name: 'Kotlin' });
    const swift = set.getByRole('tab', { name: 'Swift' });
    await expect(kotlin).toHaveAttribute('aria-selected', 'true');
    await kotlin.focus();
    await page.keyboard.press('ArrowRight');
    await expect(swift).toBeFocused();
    await expect(swift).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tabpanel', { name: 'Swift' })).toBeVisible();
    await expect(page.getByRole('tabpanel', { name: 'Kotlin' })).toBeHidden();
    await page.keyboard.press('Home');
    await expect(kotlin).toBeFocused();
    await page.keyboard.press('End');
    await expect(swift).toBeFocused();
  });

  test('the tabs are in the page as served, so nothing shifts when the script runs', async ({
    request,
  }) => {
    const html = await (await request.get('/_design')).text();
    expect(html).toMatch(
      /role="tablist"[^>]*aria-label="Code"|aria-label="Code"[^>]*role="tablist"/,
    );
  });

  test('a single block keeps its label and gets no tabs', async ({ page }) => {
    await page.goto('/open-source/aalekh');
    await expect(page.getByRole('tablist')).toHaveCount(0);
    await expect(page.locator('.tab-label').first()).toBeVisible();
  });
});

test.describe('module graphs', () => {
  test('highlight what a module depends on, from the list, and hear it', async ({ page }) => {
    await page.goto('/open-source/aalekh');
    const list = page.getByLabel('Highlight what a module depends on');
    await list.selectOption({ label: 'foryou' });
    await expect(page.locator('[data-graph-status]')).toHaveText(
      /^foryou depends on .*\bdata\b.*\.$/,
    );
    await expect(page.locator('.node[data-node=":feature:foryou"]')).not.toHaveAttribute(
      'data-dim',
    );
    await expect(page.locator('.node[data-node=":app"]')).toHaveAttribute('data-dim');
    await list.selectOption({ label: 'None' });
    await expect(page.locator('.node[data-dim]')).toHaveCount(0);
  });

  test('a forbidden dependency appears only on request, and never in the text version', async ({
    page,
  }) => {
    await page.goto('/open-source/aalekh');
    const edge = page.locator('.edge.forbidden');
    const toggle = page.getByRole('button', { name: 'Add a forbidden dependency' });
    await expect(edge).toBeHidden();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(edge).toBeVisible();
    await expect(page.locator('[data-graph-status]')).toContainText(
      'which Now in Android does not have',
    );
    // The text version's line for :core:data (its first name is the module itself).
    const dataDependsOn = await page
      .locator('details li')
      .evaluateAll((items) =>
        items
          .filter((item) => item.querySelector('code')?.textContent === ':core:data')
          .map((item) => item.textContent ?? ''),
      );
    expect(dataDependsOn).toHaveLength(1);
    expect(dataDependsOn[0]).not.toContain(':feature:foryou');
    await toggle.click();
    await expect(edge).toBeHidden();
  });
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('nothing animates, even when a reader acts', async ({ page }) => {
    await page.goto('/');
    expect(await animationNames(page)).toEqual([]);
    await page.getByRole('button', { name: 'BS (Bikram Sambat)' }).click();
    await page.goto('/open-source/aalekh');
    await page.getByRole('button', { name: 'Add a forbidden dependency' }).click();
    await page.getByLabel('Highlight what a module depends on').selectOption({ label: 'app' });
    await page.locator('.expressive-code .copy button').first().click();
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  });
});

test.describe('Save-Data', () => {
  test('turns off the plate and the scroll reveals', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', { value: { saveData: true } });
    });
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-save-data', '');
    expect(await animationNames(page)).toEqual([]);
    await page.goto('/products/tallyo');
    expect(await clipOf(page, 'figure .edges')).toBe('none');
  });
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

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
});
