import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { absoluteUrl, SITE_URL } from '../../src/lib/urls.ts';
import { isIndexable, parse, type HTMLElement } from '../lib/html.ts';
import type { Finding, Guard, Page } from '../types.ts';

/**
 * Every page search engines may index says what it is, completely: a title and a description of
 * a length results show whole, its canonical URL, Open Graph and Twitter tags, a 1200 × 630 card,
 * and structured data that parses, carries what its type needs, and matches the kind of page
 * (an app on a product page, source code on a library page, breadcrumbs below Home). The sitemap
 * lists exactly those pages, and robots.txt points to it.
 */

export const TITLE_LENGTH = { min: 10, max: 70 } as const;
export const DESCRIPTION_LENGTH = { min: 50, max: 160 } as const;
export const CARD_SIZE = { width: 1200, height: 630 } as const;

/** The structured data each kind of page carries, besides breadcrumbs below Home. */
export const PAGE_TYPES: readonly { readonly route: RegExp; readonly types: readonly string[] }[] =
  [
    { route: /^\/$/, types: ['WebSite', 'Person'] },
    { route: /^\/about$/, types: ['ProfilePage'] },
    { route: /^\/(?:nadira|products\/[^/]+)$/, types: ['SoftwareApplication'] },
    { route: /^\/open-source\/[^/]+$/, types: ['SoftwareSourceCode'] },
    { route: /^\/writing\/(?!series\/)[^/]+$/, types: ['BlogPosting'] },
  ];

/** What each type needs before a search engine can use it. */
const REQUIRED: Readonly<Record<string, readonly string[]>> = {
  WebSite: ['name', 'url'],
  Person: ['name', 'url'],
  ProfilePage: ['url', 'mainEntity'],
  SoftwareApplication: ['name', 'url'],
  SoftwareSourceCode: ['name', 'url', 'codeRepository'],
  BlogPosting: ['headline', 'datePublished', 'author', 'url'],
  BreadcrumbList: ['itemListElement'],
};

export interface ImageSize {
  readonly width: number;
  readonly height: number;
}

/** A PNG's size, from its header; undefined when `data` is not a PNG. */
export function pngSize(data: Uint8Array): ImageSize | undefined {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (data.length < 24 || signature.some((byte, at) => data[at] !== byte)) return undefined;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

const meta = (root: HTMLElement, key: string) =>
  root
    .querySelector(`meta[property="${key}"], meta[name="${key}"]`)
    ?.getAttribute('content')
    ?.trim() ?? '';

type JsonObject = Record<string, unknown>;

const isObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const present = (value: unknown) =>
  value !== undefined &&
  value !== null &&
  value !== '' &&
  !(Array.isArray(value) && value.length === 0);

function checkBreadcrumbs(list: JsonObject, canonical: string, error: (m: string) => void): void {
  const items = Array.isArray(list['itemListElement']) ? list['itemListElement'] : [];
  items.forEach((item: unknown, index) => {
    const crumb = isObject(item) ? item : {};
    if (crumb['position'] !== index + 1)
      error(`breadcrumb ${index + 1} has position ${String(crumb['position'])}`);
    if (!present(crumb['name'])) error(`breadcrumb ${index + 1} has no name`);
    const url = crumb['item'];
    if (typeof url !== 'string' || !(url === SITE_URL || url.startsWith(`${SITE_URL}/`))) {
      error(`breadcrumb ${index + 1} is not a URL on ${SITE_URL}`);
    }
  });
  const first = isObject(items[0]) ? items[0]['item'] : undefined;
  const last = isObject(items.at(-1)) ? items.at(-1)['item'] : undefined;
  if (first !== SITE_URL) error('the breadcrumbs do not start at Home');
  if (last !== canonical) error('the last breadcrumb is not the page itself');
}

function checkStructuredData(
  root: HTMLElement,
  route: string,
  canonical: string,
  error: (m: string) => void,
): void {
  const types = new Set<string>();
  for (const script of root.querySelectorAll('script[type="application/ld+json"]')) {
    let data: unknown;
    try {
      data = JSON.parse(script.text);
    } catch {
      error('a JSON-LD script does not parse');
      continue;
    }
    if (!isObject(data)) {
      error('a JSON-LD script is not one object');
      continue;
    }
    const type = data['@type'];
    if (data['@context'] !== 'https://schema.org')
      error(`JSON-LD ${String(type)} has no schema.org @context`);
    if (typeof type !== 'string') {
      error('a JSON-LD object has no @type');
      continue;
    }
    types.add(type);
    for (const property of REQUIRED[type] ?? []) {
      if (!present(data[property])) error(`JSON-LD ${type} has no ${property}`);
    }
    if (type === 'BreadcrumbList') checkBreadcrumbs(data, canonical, error);
  }
  const expected = [
    ...(PAGE_TYPES.find((kind) => kind.route.test(route))?.types ?? []),
    ...(route === '/' ? [] : ['BreadcrumbList']),
  ];
  for (const type of expected) {
    if (!types.has(type))
      error(`a page like ${route} carries JSON-LD ${type}, and this one does not`);
  }
}

/**
 * Checks one page. `imageAt` gives the size of the PNG at a URL path in the build, or undefined
 * when there is none.
 */
export function checkSeoPage(
  page: Page,
  imageAt: (urlPath: string) => ImageSize | undefined,
): Finding[] {
  const root = parse(page.html);
  if (!isIndexable(root)) return [];
  const findings: Finding[] = [];
  const error = (message: string) => findings.push({ file: page.file, level: 'error', message });

  const title = root.querySelector('title')?.text.trim() ?? '';
  const description = meta(root, 'description');
  for (const [name, value, { min, max }] of [
    ['title', title, TITLE_LENGTH],
    ['description', description, DESCRIPTION_LENGTH],
  ] as const) {
    if (value.length < min || value.length > max) {
      error(`the ${name} is ${value.length} characters; keep it within ${min}–${max}: "${value}"`);
    }
  }

  const canonical = absoluteUrl(page.route);
  const links = root
    .querySelectorAll('link[rel="canonical"]')
    .map((link) => link.getAttribute('href'));
  if (links.length !== 1 || links[0] !== canonical) {
    error(
      `the canonical URL is ${links.length === 0 ? 'missing' : links.join(', ')}; expected ${canonical}`,
    );
  }

  for (const key of ['og:type', 'og:site_name', 'og:image:alt']) {
    if (meta(root, key) === '') error(`no ${key}`);
  }
  if (meta(root, 'og:url') !== canonical) error(`og:url is not the canonical URL ${canonical}`);
  if (meta(root, 'og:title') !== title) error('og:title is not the page title');
  if (meta(root, 'og:description') !== description)
    error('og:description is not the page description');
  if (meta(root, 'twitter:card') !== 'summary_large_image')
    error('twitter:card is not summary_large_image');

  const image = meta(root, 'og:image');
  if (!image.startsWith(`${SITE_URL}/og/`)) {
    error(`og:image ${image === '' ? 'is missing' : `is not a card on ${SITE_URL}/og/`}`);
  } else {
    const size = imageAt(image.slice(SITE_URL.length));
    if (!size) error(`no PNG card at ${image}`);
    else if (size.width !== CARD_SIZE.width || size.height !== CARD_SIZE.height) {
      error(`the card at ${image} is ${size.width} × ${size.height}, not 1200 × 630`);
    }
    if (meta(root, 'og:image:width') !== '1200' || meta(root, 'og:image:height') !== '630') {
      error('og:image:width and og:image:height do not say 1200 × 630');
    }
  }

  checkStructuredData(root, page.route, canonical, error);
  return findings;
}

const locs = (xml: string) =>
  [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map(([, url = '']) =>
    url.replaceAll('&amp;', '&').replaceAll('&lt;', '<').replaceAll('&gt;', '>').trim(),
  );

/** The sitemap lists exactly the indexable pages; its index and robots.txt lead to it. */
export function checkSitemap(
  files: {
    readonly robots: string | undefined;
    readonly index: string | undefined;
    readonly sitemap: string | undefined;
  },
  indexable: readonly string[],
): Finding[] {
  const findings: Finding[] = [];
  const error = (file: string, message: string) => findings.push({ file, level: 'error', message });
  const indexUrl = `${SITE_URL}/sitemap-index.xml`;
  const sitemapUrl = `${SITE_URL}/sitemap.xml`;
  if (!files.robots?.split('\n').some((line) => line.trim() === `Sitemap: ${indexUrl}`)) {
    error('robots.txt', `robots.txt does not point to ${indexUrl}`);
  }
  if (files.index === undefined) error('sitemap-index.xml', 'there is no sitemap index');
  else if (locs(files.index).join() !== sitemapUrl) {
    error('sitemap-index.xml', `the sitemap index should list ${sitemapUrl} alone`);
  }
  if (files.sitemap === undefined) {
    error('sitemap.xml', 'there is no sitemap');
    return findings;
  }
  const listed = locs(files.sitemap);
  const expected = new Set(indexable);
  for (const url of new Set(listed.filter((url, at) => listed.indexOf(url) !== at))) {
    error('sitemap.xml', `${url} is listed twice`);
  }
  for (const url of listed) {
    if (!expected.has(url))
      error('sitemap.xml', `${url} is in the sitemap but is not a page to index`);
  }
  for (const url of expected) {
    if (!listed.includes(url))
      error('sitemap.xml', `${url} is a page to index but is not in the sitemap`);
  }
  return findings;
}

export const seoCompleteness: Guard = {
  name: 'seoCompleteness',
  description:
    'Indexable pages have a canonical URL, title and description lengths, Open Graph tags, a 1200 × 630 card and the structured data of their kind; the sitemap lists exactly them.',
  run({ distDir, pages }) {
    const read = (urlPath: string) => {
      const file = path.join(distDir, ...urlPath.split('/'));
      return existsSync(file) ? readFileSync(file) : undefined;
    };
    const imageAt = (urlPath: string) => {
      const data = read(urlPath);
      return data && pngSize(data);
    };
    const findings = pages.flatMap((page) => checkSeoPage(page, imageAt));
    const indexable = pages
      .filter((page) => isIndexable(parse(page.html)))
      .map((page) => absoluteUrl(page.route));
    const text = (urlPath: string) => read(urlPath)?.toString('utf8');
    const sitemapFiles = {
      robots: text('/robots.txt'),
      index: text('/sitemap-index.xml'),
      sitemap: text('/sitemap.xml'),
    };
    return [...findings, ...checkSitemap(sitemapFiles, indexable)];
  },
};
