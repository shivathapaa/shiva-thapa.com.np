import { gzipSync } from 'node:zlib';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { SITE_PAGES } from './site-pages.ts';

const PAGES = [...SITE_PAGES, '/_design', '/this-page-does-not-exist'];
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

async function settle(page: Page) {
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
}

async function axeViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  return violations.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.target).join(', ')}`);
}

/** Script elements a browser would run; JSON-LD stays, as data. */
const EXECUTED_SCRIPT = /<script\b(?![^>]*\btype="application\/ld\+json")[^>]*>[\s\S]*?<\/script>/g;

/**
 * Serves the site's pages to `page` with their scripts removed: the page a reader without
 * JavaScript gets. axe needs scripts itself, so it cannot run with JavaScript off. This is that
 * page exactly because everything that needs a script hangs off `:root[data-js]`, which only the
 * boot script sets; the site has no <noscript> and no `scripting` media query.
 */
async function withoutScripts(page: Page) {
  await page.route('**/*', async (route) => {
    if (route.request().resourceType() !== 'document') return route.continue();
    const response = await route.fetch();
    const body = (await response.text()).replace(EXECUTED_SCRIPT, '');
    return route.fulfill({ response, body });
  });
}

test.describe('accessibility', () => {
  for (const path of PAGES) {
    for (const colorScheme of ['light', 'dark'] as const) {
      test(`${path} has no axe violations (${colorScheme})`, async ({ page }) => {
        await page.emulateMedia({ colorScheme });
        await page.goto(path);
        await settle(page);
        expect(await axeViolations(page)).toEqual([]);
      });
    }

    test(`${path} has no axe violations without JavaScript`, async ({ page }) => {
      await withoutScripts(page);
      await page.goto(path);
      await settle(page);
      expect(await page.locator('html').getAttribute('data-js')).toBeNull();
      expect(await axeViolations(page)).toEqual([]);
    });
  }

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`/work has no axe violations with the list narrowed (${colorScheme})`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme });
      await page.goto('/work');
      await page.getByRole('radio', { name: 'Field technology' }).check();
      await settle(page);
      expect(await axeViolations(page)).toEqual([]);
    });
  }

  test('/_design has no axe violations at 360 px', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 760 });
    await page.goto('/_design');
    await settle(page);
    expect(await axeViolations(page)).toEqual([]);
  });
});

test.describe('page weight', () => {
  test('the boot script comes first, inline, under 1 KB', async ({ page }) => {
    await page.goto('/');
    const first = await page
      .locator('head script')
      .first()
      .evaluate((script) => ({ src: script.getAttribute('src'), text: script.textContent ?? '' }));
    expect(first.src).toBeNull();
    expect(new TextEncoder().encode(first.text).length).toBeLessThanOrEqual(1024);
  });

  // Own JavaScript, compressed: 5 KB on prose pages, 25 KB where a figure is
  // interactive. Data blocks such as JSON-LD are not scripts that run.
  for (const path of [...SITE_PAGES, '/_design']) {
    test(`own JavaScript on ${path} stays within its budget`, async ({ page, request }) => {
      await page.goto(path);
      const scripts = await page.locator('script').evaluateAll((elements) =>
        elements
          .filter((element) => ['', 'module'].includes(element.getAttribute('type') ?? ''))
          .map((element) => ({
            src: element.getAttribute('src'),
            text: element.textContent ?? '',
          })),
      );
      let bytes = 0;
      for (const { src, text } of scripts) {
        const body = src ? await (await request.get(src)).body() : Buffer.from(text);
        bytes += gzipSync(body).length;
      }
      const interactive = (await page.locator('[data-module-graph]').count()) > 0;
      expect(bytes).toBeLessThanOrEqual((interactive ? 25 : 5) * 1024);
    });
  }

  for (const path of PAGES) {
    test(`every script, stylesheet and preload on ${path} resolves`, async ({ page, request }) => {
      await page.goto(path);
      const urls = await page
        .locator('script[src], link[href]')
        .evaluateAll((elements) =>
          elements.map(
            (element) => element.getAttribute('src') ?? element.getAttribute('href') ?? '',
          ),
        );
      for (const url of urls.filter((href) => href.startsWith('/'))) {
        expect((await request.get(url)).status(), url).toBe(200);
      }
    });
  }

  test('the three preloaded fonts total 70 KB or less', async ({ page, request }) => {
    await page.goto('/');
    const hrefs = await page
      .locator('link[rel="preload"][as="font"]')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''));
    expect(hrefs).toHaveLength(3);
    let total = 0;
    for (const href of hrefs) {
      total += (await (await request.get(href)).body()).length;
    }
    expect(total).toBeLessThanOrEqual(70 * 1024);
  });

  for (const [path, width] of [
    ['/', 1280],
    ['/_design', 360],
  ] as const) {
    test(`swapping in the web fonts barely moves ${path} at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.route('**/*.woff2', async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        await route.continue();
      });
      await page.addInitScript(() => {
        const record = window as unknown as { layoutShift: number };
        record.layoutShift = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as (PerformanceEntry & {
            value: number;
            hadRecentInput: boolean;
          })[]) {
            if (!entry.hadRecentInput) record.layoutShift += entry.value;
          }
        }).observe({ type: 'layout-shift', buffered: true });
      });
      await page.goto(path);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(250);
      const shift = await page.evaluate(
        () => (window as unknown as { layoutShift: number }).layoutShift,
      );
      expect(shift).toBeLessThan(0.02);
    });
  }
});

test.describe('theme', () => {
  test('a chosen theme applies before first paint on the next page', async ({ page }) => {
    await page.goto('/_design');
    const theme = page.getByRole('group', { name: 'Theme' });
    await theme.getByRole('button', { name: 'Dark' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(theme.getByRole('button', { name: 'Dark' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // Record the theme at the moment <body> is parsed, before anything can paint. Init scripts
    // run before <html> exists, so watch the whole document.
    await page.addInitScript(() => {
      new MutationObserver((_, observer) => {
        if (document.body) {
          (window as unknown as { themeAtBody?: string | undefined }).themeAtBody =
            document.documentElement.dataset['theme'];
          observer.disconnect();
        }
      }).observe(document, { childList: true, subtree: true });
    });
    await page.goto('/');
    expect(
      await page.evaluate(() => (window as unknown as { themeAtBody?: string }).themeAtBody),
    ).toBe('dark');
    await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(20, 19, 17)');
    await expect(
      page.getByRole('group', { name: 'Theme' }).getByRole('button', { name: 'Dark' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('small screens', () => {
  test.use({ viewport: { width: 360, height: 760 } });

  test('the Menu button opens a modal sheet; Escape closes it and returns focus', async ({
    page,
  }) => {
    await page.goto('/');
    const menuButton = page.getByRole('button', { name: 'Menu' });
    await menuButton.click();
    const sheet = page.getByRole('dialog', { name: 'Menu' });
    await expect(sheet).toBeVisible();
    expect(await sheet.evaluate((dialog) => dialog.matches(':modal'))).toBe(true);
    await expect(sheet.getByRole('link', { name: 'Open Source' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(menuButton).toBeFocused();
  });

  for (const path of [...SITE_PAGES, '/_design']) {
    test(`${path} does not scroll sideways`, async ({ page }) => {
      await page.goto(path);
      const [scroll, client] = await page.evaluate(() => [
        document.documentElement.scrollWidth,
        document.documentElement.clientWidth,
      ]);
      expect(scroll).toBeLessThanOrEqual(client);
    });
  }

  test('a sidenote opens in place when its marker is tapped', async ({ page }) => {
    await page.goto('/_design');
    const note = page.locator('#note-1');
    await expect(note).toBeHidden();
    await page.getByRole('link', { name: 'Note 1' }).click();
    await expect(note).toBeVisible();
  });
});

test('a line break before an inline element still reads as a space', async ({ page }) => {
  await page.goto('/_design');
  await expect(page.locator('section[aria-labelledby="motion"] > p')).toContainText(
    'sits behind prefers-reduced-motion',
  );
});

test.describe('facts and dates', () => {
  test('notes are numbered in reading order and the evidence links back to its note', async ({
    page,
  }) => {
    await page.goto('/_design');
    await expect(page.locator('.sidenote')).toHaveCount(2);
    await expect(page.locator('#note-1')).toHaveAttribute('data-kind', 'note');
    await expect(page.locator('#note-2')).toHaveAttribute('data-kind', 'evidence');
    const evidence = page.getByRole('region', { name: 'Evidence' });
    await expect(evidence.locator('data[data-fact]')).toHaveCount(3);
    await evidence.getByRole('link', { name: 'back to note 2' }).click();
    await expect(page).toHaveURL(/#note-2-reference$/);
  });

  test("dates follow the reader's calendar, AD by default", async ({ page }) => {
    await page.goto('/_design');
    const date = page.locator('time[datetime="2026-12-04"]').first();
    await expect(date).toHaveText('4 Dec 2026', { useInnerText: true });
    await page.evaluate(() => localStorage.setItem('dates', 'bs'));
    await page.reload();
    await expect(date).toHaveText('18 Mangsir 2083', { useInnerText: true });
  });
});
