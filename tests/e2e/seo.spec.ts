import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { SITE_PAGES } from './site-pages.ts';

const SITE = 'https://shiva-thapa.com.np';

/** Parses `text` as XML in the browser; returns the root element's name and namespace. */
const parseXml = (page: Page, text: string) =>
  page.evaluate((source) => {
    const document = new DOMParser().parseFromString(source, 'application/xml');
    const error = document.querySelector('parsererror');
    return {
      error: error?.textContent ?? null,
      root: document.documentElement.localName,
      namespace: document.documentElement.namespaceURI,
    };
  }, text);

test.describe('search and sharing', () => {
  test('every page has its canonical URL, a card that loads, and JSON-LD that parses', async ({
    page,
    request,
  }) => {
    for (const path of SITE_PAGES) {
      await page.goto(path);
      const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
      expect(canonical).toBe(`${SITE}${path === '/' ? '' : path}`);
      const image = await page.locator('meta[property="og:image"]').getAttribute('content');
      const card = await request.get(image?.replace(SITE, '') ?? '');
      expect(card.status(), `${path}: ${image}`).toBe(200);
      expect(card.headers()['content-type']).toBe('image/png');
      for (const json of await page
        .locator('script[type="application/ld+json"]')
        .allTextContents()) {
        expect(() => JSON.parse(json) as unknown, path).not.toThrow();
      }
    }
  });

  test('pages prefetch on intent, through speculation rules the browser accepts', async ({
    page,
  }) => {
    await page.goto('/');
    expect(await page.evaluate(() => HTMLScriptElement.supports('speculationrules'))).toBe(true);
    const rules = await page.locator('script[type="speculationrules"]').textContent();
    expect(JSON.parse(rules ?? '')).toHaveProperty('prefetch');
  });

  test('the 404 page and the specimen stay out of search results', async ({ page }) => {
    for (const path of ['/this-page-does-not-exist', '/_design']) {
      await page.goto(path);
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
      await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
    }
  });
});

test.describe('feeds and root files', () => {
  test('RSS and Atom are well-formed XML, and JSON Feed is version 1.1', async ({
    page,
    request,
  }) => {
    await page.goto('/');
    const rss = await parseXml(page, await (await request.get('/feed.xml')).text());
    expect(rss).toEqual({ error: null, root: 'rss', namespace: null });
    const atom = await parseXml(page, await (await request.get('/atom.xml')).text());
    expect(atom).toEqual({ error: null, root: 'feed', namespace: 'http://www.w3.org/2005/Atom' });
    const json = (await (await request.get('/feed.json')).json()) as Record<string, unknown>;
    expect(json).toMatchObject({ version: 'https://jsonfeed.org/version/1.1', items: [] });
    // Every page offers the feeds to readers that look for them.
    await expect(page.locator('link[rel="alternate"][href="/feed.xml"]')).toHaveCount(1);
  });

  test('the sitemap index leads to a sitemap of every page', async ({ page, request }) => {
    await page.goto('/');
    const robots = await (await request.get('/robots.txt')).text();
    expect(robots).toContain(`Sitemap: ${SITE}/sitemap-index.xml`);
    const index = await (await request.get('/sitemap-index.xml')).text();
    expect(await parseXml(page, index)).toMatchObject({ error: null, root: 'sitemapindex' });
    const sitemap = await (await request.get('/sitemap.xml')).text();
    expect(await parseXml(page, sitemap)).toMatchObject({ error: null, root: 'urlset' });
    for (const path of SITE_PAGES) {
      expect(sitemap).toContain(`<loc>${SITE}${path === '/' ? '' : path}</loc>`);
    }
  });

  test('security.txt, humans.txt, app-ads.txt and the icons are served', async ({ request }) => {
    const security = await request.get('/.well-known/security.txt');
    expect(security.status()).toBe(200);
    expect(await security.text()).toMatch(/^Contact: mailto:.+\nExpires: \d{4}-/);
    for (const [path, type] of [
      ['/humans.txt', 'text/plain'],
      ['/app-ads.txt', 'text/plain'],
      ['/favicon.svg', 'image/svg+xml'],
      ['/favicon.ico', 'image/'],
      ['/apple-touch-icon.png', 'image/png'],
    ] as const) {
      const response = await request.get(path);
      expect(response.status(), path).toBe(200);
      expect(response.headers()['content-type'], path).toContain(type);
    }
  });

  test('old and expected addresses redirect permanently', async ({ request }) => {
    for (const [from, to] of [
      ['/products/nadira', '/nadira'],
      ['/resume', '/cv'],
      ['/rss.xml', '/feed.xml'],
      ['/blog/some-post', '/writing/some-post'],
    ] as const) {
      const response = await request.get(from, { maxRedirects: 0 });
      expect(response.status(), from).toBe(301);
      expect(response.headers()['location'], from).toBe(to);
    }
  });
});
