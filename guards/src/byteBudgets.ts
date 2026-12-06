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
 * - CSS 20 KB and HTML 50 KB;
 * - the preloaded fonts 70 KB;
 * - a first visit 300 KB: the page with everything it links, and every font face its CSS
 *   declares, used or not, so the real first visit is lighter.
 */

const KB = 1024;

export const BUDGETS = {
  proseScript: 5 * KB,
  islandScript: 25 * KB,
  css: 20 * KB,
  html: 50 * KB,
  preloadedFonts: 70 * KB,
  firstVisit: 300 * KB,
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

/** The modules a script imports, statically or not, as written: `from"./a.js"`, `import("./b.js")`. */
function importsOf(source: string): string[] {
  const specifiers = source.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)["']([^"']+\.m?js)["']/g);
  return [...specifiers].map((match) => match[1] ?? '');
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
  const load = (url: string, base: string, compress: boolean) => {
    const urlPath = localPath(url, base);
    if (urlPath === undefined) return undefined;
    const data = read(urlPath);
    if (!data) {
      missing.push(urlPath);
      return undefined;
    }
    const bytes = compress ? compressed(data) : data.length;
    fetched.set(urlPath, bytes);
    return { urlPath, data, bytes };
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
  const pending: [string, string][] = [];
  for (const element of root.querySelectorAll('script')) {
    if (!JAVASCRIPT.has((element.getAttribute('type') ?? '').trim().toLowerCase())) continue;
    const src = element.getAttribute('src');
    if (src) pending.push([src, page.route]);
    else script += compressed(element.rawText);
  }
  const seen = new Set<string>();
  while (pending.length > 0) {
    const [url, base] = pending.pop() ?? ['', ''];
    const urlPath = localPath(url, base);
    if (urlPath === undefined || seen.has(urlPath)) continue;
    seen.add(urlPath);
    const file = load(url, base, true);
    if (!file) continue;
    script += file.bytes;
    for (const specifier of importsOf(file.data.toString('utf8'))) {
      pending.push([specifier, urlPath]);
    }
  }

  let preloadedFonts = 0;
  for (const link of root.querySelectorAll('link[rel~="preload"][as="font"][href]')) {
    preloadedFonts += load(link.getAttribute('href') ?? '', page.route, false)?.bytes ?? 0;
  }
  for (const css of stylesheets) {
    for (const url of fontFiles(css)) load(url, page.route, false);
  }
  for (const image of root.querySelectorAll('img[src]')) {
    load(image.getAttribute('src') ?? '', page.route, false);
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
  return findings;
}

export const byteBudgets: Guard = {
  name: 'byteBudgets',
  description:
    'Each page within its budgets, compressed: own JavaScript 5 KB (25 KB with an interactive figure), CSS 20 KB, HTML 50 KB, preloaded fonts 70 KB, a first visit 300 KB.',
  run({ distDir, pages }) {
    const read: Reader = (urlPath) => {
      const file = path.join(distDir, ...urlPath.split('/'));
      return existsSync(file) ? readFileSync(file) : undefined;
    };
    return pages.flatMap((page) => checkBudgets(page, pageWeights(page, read)));
  },
};
