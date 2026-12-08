import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { SITE_URL } from '../../src/lib/urls.ts';
import { parse } from '../lib/html.ts';
import type { Finding, Guard, Page } from '../types.ts';

/**
 * The page-weight budgets, measured on the built files as they travel: text
 * gzip-compressed (Cloudflare's Brotli is smaller still), fonts and images as they are.
 *
 * - own JavaScript: 5 KB on a prose page, 25 KB on a page with an interactive figure, counting
 *   inline scripts, script files and every module they import;
 * - each module a page loads only when asked (`import()`, a demo behind a button): 100 KB with
 *   what it imports, apart from files the page has already loaded, and no more than a button
 *   that loads it says (`data-download-kb`);
 * - CSS 20 KB and HTML 50 KB;
 * - the preloaded fonts 70 KB;
 * - a first visit 300 KB: the page with everything it links, and every font face its CSS
 *   declares, used or not, so the real first visit is lighter. An image counts at its heaviest
 *   candidate, the one a high-density screen may load: for a `<picture>`, the heaviest in its
 *   first `<source>` (the format a current browser picks); for an `<img>`, the heaviest of its
 *   `srcset` and `src`.
 */

const KB = 1024;

export const BUDGETS = {
  proseScript: 5 * KB,
  islandScript: 25 * KB,
  css: 20 * KB,
  html: 50 * KB,
  preloadedFonts: 70 * KB,
  firstVisit: 300 * KB,
  onRequest: 100 * KB,
} as const;

/** Script types that hold JavaScript; speculation rules and JSON-LD are data. */
const JAVASCRIPT = new Set(['', 'module', 'text/javascript', 'application/javascript']);

/** Interactive figures: a page with one may use the larger script budget. */
const ISLANDS = '[data-module-graph]';

/** Reads a file of the build by its URL path; undefined when there is none. */
export type Reader = (urlPath: string) => Buffer | undefined;

export interface Weights {
  readonly island: boolean;
  readonly html: number;
  readonly css: number;
  readonly script: number;
  readonly preloadedFonts: number;
  readonly firstVisit: number;
  /** Each module loaded on request, by URL path, and what it adds with its imports. */
  readonly onRequest: readonly { readonly module: string; readonly bytes: number }[];
  /** The download sizes the page states (`data-download-kb`), in kilobytes. */
  readonly stated: readonly number[];
  /** Same-origin files the page refers to that the build does not have. */
  readonly missing: readonly string[];
}

const ORIGIN = new URL(SITE_URL).origin;

/** The URL path of `url` as written on the page at `base`, or undefined for another origin. */
function localPath(url: string, base: string): string | undefined {
  if (url.startsWith('data:')) return undefined;
  const resolved = new URL(url, `${ORIGIN}${base}`);
  return resolved.origin === ORIGIN ? decodeURIComponent(resolved.pathname) : undefined;
}

const compressed = (data: Buffer | string) => gzipSync(data).length;

/**
 * The modules a script imports, as written: with the script (`from"./a.js"`, `import"./b.js"`),
 * and on request (`import("./c.js")`).
 */
export function importsOf(source: string): {
  readonly static: readonly string[];
  readonly dynamic: readonly string[];
} {
  const found = (pattern: RegExp) => [...source.matchAll(pattern)].map((match) => match[1] ?? '');
  return {
    static: found(/(?:\bfrom\s*|\bimport\s*)["']([^"']+\.m?js)["']/g),
    // A specifier in import() may be a template literal, as Vite writes them.
    dynamic: found(/\bimport\s*\(\s*["'`]([^"'`]+\.m?js)["'`]\s*\)/g),
  };
}

/** The URLs a `srcset` attribute lists, without their width or density descriptors. */
export function srcsetUrls(srcset: string): string[] {
  return srcset
    .split(/,\s+/)
    .map((candidate) => candidate.trim().split(/\s+/)[0] ?? '')
    .filter((url) => url.length > 0);
}

/** The font files declared by @font-face rules in `css`. */
function fontFiles(css: string): string[] {
  const faces = css.match(/@font-face\s*\{[^}]*\}/g) ?? [];
  return faces.flatMap((face) =>
    [...face.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].map((match) => match[1] ?? ''),
  );
}

/** What `page` weighs, reading the files it refers to with `read`. */
export function pageWeights(page: Page, read: Reader): Weights {
  const root = parse(page.html);
  const missing: string[] = [];
  const fetched = new Map<string, number>(); // URL path → bytes on the wire, for the first visit
  const load = (url: string, base: string, compress: boolean, firstVisit = true) => {
    const urlPath = localPath(url, base);
    if (urlPath === undefined) return undefined;
    const data = read(urlPath);
    if (!data) {
      missing.push(urlPath);
      return undefined;
    }
    const bytes = compress ? compressed(data) : data.length;
    if (firstVisit) fetched.set(urlPath, bytes);
    return { urlPath, data, bytes };
  };
  /**
   * The bytes of the modules `entries` load with them, skipping those in `loaded` (and adding the
   * rest to it), and the modules they load on request.
   */
  const walk = (
    entries: readonly (readonly [string, string])[],
    loaded: Set<string>,
    firstVisit: boolean,
  ) => {
    let bytes = 0;
    const onRequest: [string, string][] = [];
    const queue = [...entries];
    for (let next = queue.pop(); next; next = queue.pop()) {
      const [url, base] = next;
      const urlPath = localPath(url, base);
      if (urlPath === undefined || loaded.has(urlPath)) continue;
      loaded.add(urlPath);
      const file = load(url, base, true, firstVisit);
      if (!file) continue;
      bytes += file.bytes;
      const imports = importsOf(file.data.toString('utf8'));
      queue.push(...imports.static.map((specifier) => [specifier, urlPath] as const));
      onRequest.push(
        ...imports.dynamic.map((specifier) => [specifier, urlPath] as [string, string]),
      );
    }
    return { bytes, onRequest };
  };

  const html = compressed(page.html);

  let css = 0;
  const stylesheets: string[] = [];
  for (const link of root.querySelectorAll('link[rel~="stylesheet"][href]')) {
    const file = load(link.getAttribute('href') ?? '', page.route, true);
    if (file) {
      css += file.bytes;
      stylesheets.push(file.data.toString('utf8'));
    }
  }
  for (const style of root.querySelectorAll('style')) {
    css += compressed(style.rawText);
    stylesheets.push(style.rawText);
  }

  let script = 0;
  const entries: [string, string][] = [];
  const requested: [string, string][] = [];
  for (const element of root.querySelectorAll('script')) {
    if (!JAVASCRIPT.has((element.getAttribute('type') ?? '').trim().toLowerCase())) continue;
    const src = element.getAttribute('src');
    if (src) {
      entries.push([src, page.route]);
      continue;
    }
    script += compressed(element.rawText);
    const imports = importsOf(element.rawText);
    entries.push(...imports.static.map((specifier) => [specifier, page.route] as [string, string]));
    requested.push(
      ...imports.dynamic.map((specifier) => [specifier, page.route] as [string, string]),
    );
  }
  const loaded = new Set<string>();
  const own = walk(entries, loaded, true);
  script += own.bytes;
  requested.push(...own.onRequest);
  const onRequest = new Map<string, number>();
  for (const [url, base] of requested) {
    const module = localPath(url, base);
    if (module === undefined || onRequest.has(module)) continue;
    // What is already loaded costs nothing more; each request is measured on its own.
    onRequest.set(module, walk([[url, base]], new Set(loaded), false).bytes);
  }

  let preloadedFonts = 0;
  for (const link of root.querySelectorAll('link[rel~="preload"][as="font"][href]')) {
    preloadedFonts += load(link.getAttribute('href') ?? '', page.route, false)?.bytes ?? 0;
  }
  for (const css of stylesheets) {
    for (const url of fontFiles(css)) load(url, page.route, false);
  }
  /** Loads the heaviest of `urls` (one image, in several sizes) into the first visit. */
  const loadHeaviest = (urls: readonly string[]) => {
    let heaviest: string | undefined;
    let most = -1;
    for (const url of urls) {
      const urlPath = localPath(url, page.route);
      if (urlPath === undefined) continue;
      const bytes = read(urlPath)?.length;
      if (bytes === undefined) missing.push(urlPath);
      else if (bytes > most) [heaviest, most] = [url, bytes];
    }
    if (heaviest !== undefined) load(heaviest, page.route, false);
  };
  for (const picture of root.querySelectorAll('picture')) {
    const source = picture.querySelector('source[srcset]');
    const image = picture.querySelector('img');
    if (source) loadHeaviest(srcsetUrls(source.getAttribute('srcset') ?? ''));
    else if (image) {
      loadHeaviest([
        ...srcsetUrls(image.getAttribute('srcset') ?? ''),
        ...(image.getAttribute('src') ? [image.getAttribute('src') ?? ''] : []),
      ]);
    }
  }
  for (const image of root.querySelectorAll('img')) {
    if (image.closest('picture')) continue;
    loadHeaviest([
      ...srcsetUrls(image.getAttribute('srcset') ?? ''),
      ...(image.getAttribute('src') ? [image.getAttribute('src') ?? ''] : []),
    ]);
  }
  for (const icon of root.querySelectorAll('link[rel~="icon"][href]')) {
    load(icon.getAttribute('href') ?? '', page.route, true);
  }

  // Inline scripts and styles travel inside the HTML, which is counted whole.
  let firstVisit = html;
  for (const bytes of fetched.values()) firstVisit += bytes;

  return {
    island: root.querySelector(ISLANDS) !== null,
    html,
    css,
    script,
    preloadedFonts,
    firstVisit,
    onRequest: [...onRequest].map(([module, bytes]) => ({ module, bytes })),
    stated: root
      .querySelectorAll('[data-download-kb]')
      .map((element) => Number(element.getAttribute('data-download-kb'))),
    missing: [...new Set(missing)],
  };
}

const kb = (bytes: number) => `${(bytes / KB).toFixed(1)} KB`;

/** What in `weights` is over budget on `page`. */
export function checkBudgets(page: Page, weights: Weights): Finding[] {
  const findings: Finding[] = [];
  const over = (what: string, bytes: number, budget: number) => {
    if (bytes > budget) {
      findings.push({
        file: page.file,
        level: 'error',
        message: `${what}: ${kb(bytes)}, over the ${kb(budget)} budget`,
      });
    }
  };
  for (const urlPath of weights.missing) {
    findings.push({
      file: page.file,
      level: 'error',
      message: `refers to ${urlPath}, which the build does not have`,
    });
  }
  const scriptBudget = weights.island ? BUDGETS.islandScript : BUDGETS.proseScript;
  over(
    `own JavaScript (${weights.island ? 'interactive figure' : 'prose'} page)`,
    weights.script,
    scriptBudget,
  );
  over('CSS', weights.css, BUDGETS.css);
  over('HTML', weights.html, BUDGETS.html);
  over('the preloaded fonts', weights.preloadedFonts, BUDGETS.preloadedFonts);
  over('a first visit', weights.firstVisit, BUDGETS.firstVisit);
  for (const { module, bytes } of weights.onRequest) {
    over(`${module}, loaded on request`, bytes, BUDGETS.onRequest);
  }
  const largest = Math.max(0, ...weights.onRequest.map(({ bytes }) => bytes));
  for (const kilobytes of weights.stated) {
    if (!(largest < kilobytes * KB)) {
      findings.push({
        file: page.file,
        level: 'error',
        message: `a button says its download is under ${kilobytes} KB, but the page loads ${kb(largest)} on request`,
      });
    }
  }
  return findings;
}

export const byteBudgets: Guard = {
  name: 'byteBudgets',
  description:
    'Each page within its budgets, compressed: own JavaScript 5 KB (25 KB with an interactive figure, 100 KB more for a demo loaded on request), CSS 20 KB, HTML 50 KB, preloaded fonts 70 KB, a first visit 300 KB.',
  run({ distDir, pages }) {
    const read: Reader = (urlPath) => {
      const file = path.join(distDir, ...urlPath.split('/'));
      return existsSync(file) ? readFileSync(file) : undefined;
    };
    return pages.flatMap((page) => checkBudgets(page, pageWeights(page, read)));
  },
};
