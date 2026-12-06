import { describe, expect, it } from 'vitest';
import {
  checkSeoPage,
  checkSitemap,
  pngSize,
  type ImageSize,
} from '../../guards/src/seoCompleteness.ts';
import type { Page } from '../../guards/types.ts';
import { messages } from './guardFixtures.ts';

const SITE = 'https://shiva-thapa.com.np';
const DESCRIPTION =
  'Kotlin Multiplatform libraries and a Gradle plugin by Shiva Thapa, with notes.';

const ld = (data: object) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;
const crumbs = (...trail: [string, string][]) =>
  ld({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map(([name, path], index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name,
      item: `${SITE}${path === '/' ? '' : path}`,
    })),
  });

interface Options {
  title?: string;
  description?: string;
  canonical?: string;
  image?: string;
  extra?: string;
}

/** A complete indexable page at `route`, with parts swapped out by `options`. */
function seoPage(route: string, structured: string, options: Options = {}): Page {
  const url = `${SITE}${route === '/' ? '' : route}`;
  const title = options.title ?? 'Open source · Shiva Thapa';
  const description = options.description ?? DESCRIPTION;
  const image = options.image ?? `${SITE}/og${route === '/' ? '/index' : route}.png`;
  const head = [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}">`,
    options.canonical === '' ? '' : `<link rel="canonical" href="${options.canonical ?? url}">`,
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="Shiva Thapa">',
    `<meta property="og:url" content="${url}">`,
    `<meta property="og:title" content="${title}">`,
    `<meta property="og:description" content="${description}">`,
    `<meta property="og:image" content="${image}">`,
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta property="og:image:alt" content="A card.">',
    '<meta name="twitter:card" content="summary_large_image">',
    structured,
    options.extra ?? '',
  ].join('');
  return {
    file: route === '/' ? 'index.html' : `${route.slice(1)}.html`,
    route,
    html: `<!doctype html><html><head>${head}</head><body><h1>T</h1></body></html>`,
  };
}

const card = () => ({ width: 1200, height: 630 });
const openSource = crumbs(['Home', '/'], ['Open Source', '/open-source']);
const check = (page: Page, imageAt: (url: string) => ImageSize | undefined = card) =>
  messages(checkSeoPage(page, imageAt));

describe('checkSeoPage', () => {
  it('passes a complete page', () => {
    expect(check(seoPage('/open-source', openSource))).toEqual([]);
  });

  it('passes the home page with the person and the site, and no breadcrumbs', () => {
    const home = [
      ld({ '@context': 'https://schema.org', '@type': 'WebSite', name: 'S', url: SITE }),
      ld({ '@context': 'https://schema.org', '@type': 'Person', name: 'S', url: SITE }),
    ].join('');
    expect(check(seoPage('/', home, { title: 'Shiva Thapa: Engineer' }))).toEqual([]);
  });

  it('skips pages kept out of search results', () => {
    const page: Page = {
      file: '_design.html',
      route: '/_design',
      html: '<html><head><meta name="robots" content="noindex"></head><body></body></html>',
    };
    expect(check(page)).toEqual([]);
  });

  it('wants titles and descriptions of a length results show whole', () => {
    const page = seoPage('/open-source', openSource, {
      title: 'A title that goes on and on, far past the point where any result shows it whole',
      description: 'Too short.',
    });
    expect(check(page)).toEqual([
      expect.stringMatching(/^the title is 79 characters; keep it within 10–70/),
      expect.stringMatching(/^the description is 10 characters; keep it within 50–160/),
    ]);
  });

  it('wants the canonical URL, exactly', () => {
    expect(check(seoPage('/open-source', openSource, { canonical: '' }))).toContain(
      `the canonical URL is missing; expected ${SITE}/open-source`,
    );
    expect(
      check(seoPage('/open-source', openSource, { canonical: `${SITE}/open-source/` })),
    ).toContain(`the canonical URL is ${SITE}/open-source/; expected ${SITE}/open-source`);
  });

  it('wants a 1200 × 630 card that exists, on this site', () => {
    expect(check(seoPage('/open-source', openSource), () => undefined)).toEqual([
      `no PNG card at ${SITE}/og/open-source.png`,
    ]);
    expect(check(seoPage('/open-source', openSource), () => ({ width: 600, height: 315 }))).toEqual(
      [`the card at ${SITE}/og/open-source.png is 600 × 315, not 1200 × 630`],
    );
    expect(
      check(seoPage('/open-source', openSource, { image: 'https://example.com/card.png' })),
    ).toEqual([`og:image is not a card on ${SITE}/og/`]);
  });

  it('wants the structured data of the page’s kind', () => {
    expect(
      check(
        seoPage('/open-source/aalekh', crumbs(['Home', '/'], ['Aalekh', '/open-source/aalekh'])),
      ),
    ).toEqual([
      'a page like /open-source/aalekh carries JSON-LD SoftwareSourceCode, and this one does not',
    ]);
    expect(check(seoPage('/nadira', ''))).toEqual([
      'a page like /nadira carries JSON-LD SoftwareApplication, and this one does not',
      'a page like /nadira carries JSON-LD BreadcrumbList, and this one does not',
    ]);
  });

  it('wants each type to carry what it needs, and JSON that parses', () => {
    const app = ld({ '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'N' });
    const trail = crumbs(['Home', '/'], ['Products', '/products'], ['Nadira', '/nadira']);
    expect(check(seoPage('/nadira', `${app}${trail}`))).toEqual([
      'JSON-LD SoftwareApplication has no url',
    ]);
    const broken = '<script type="application/ld+json">{"@type":</script>';
    expect(check(seoPage('/open-source', `${openSource}${broken}`))).toEqual([
      'a JSON-LD script does not parse',
    ]);
  });

  it('wants breadcrumbs from Home to the page itself', () => {
    const wrong = crumbs(['Home', '/'], ['Work', '/work']);
    expect(check(seoPage('/open-source', wrong))).toEqual([
      'the last breadcrumb is not the page itself',
    ]);
  });
});

describe('checkSitemap', () => {
  const robots = `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap-index.xml\n`;
  const index = `<sitemapindex><sitemap><loc>${SITE}/sitemap.xml</loc></sitemap></sitemapindex>`;
  const sitemap = (...urls: string[]) =>
    `<urlset>${urls.map((url) => `<url><loc>${url}</loc></url>`).join('')}</urlset>`;

  it('passes a sitemap of exactly the pages to index', () => {
    expect(
      checkSitemap({ robots, index, sitemap: sitemap(SITE, `${SITE}/about`) }, [
        `${SITE}/about`,
        SITE,
      ]),
    ).toEqual([]);
  });

  it('finds pages missing, extra and listed twice', () => {
    const found = checkSitemap({ robots, index, sitemap: sitemap(SITE, SITE, `${SITE}/_design`) }, [
      SITE,
      `${SITE}/about`,
    ]);
    expect(messages(found)).toEqual([
      `${SITE} is listed twice`,
      `${SITE}/_design is in the sitemap but is not a page to index`,
      `${SITE}/about is a page to index but is not in the sitemap`,
    ]);
  });

  it('wants robots.txt and the index to lead to it', () => {
    expect(
      messages(
        checkSitemap({ robots: 'User-agent: *\n', index: undefined, sitemap: undefined }, []),
      ),
    ).toEqual([
      `robots.txt does not point to ${SITE}/sitemap-index.xml`,
      'there is no sitemap index',
      'there is no sitemap',
    ]);
  });
});

describe('pngSize', () => {
  it('reads the size from a PNG header and refuses anything else', () => {
    const header = Uint8Array.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 4,
      0xb0, 0, 0, 2, 0x76,
    ]);
    expect(pngSize(header)).toEqual({ width: 1200, height: 630 });
    expect(pngSize(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBe(
      undefined,
    );
  });
});
