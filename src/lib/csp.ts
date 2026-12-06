/**
 * The site's Content Security Policy: one policy for every response, sent as a header from
 * dist/_headers. A header is in force from a page's first byte; a <meta> policy would arrive after
 * the inline boot script and styles at the top of <head>, and could not set frame-ancestors.
 *
 * Scripts, styles, fonts and images come only from the site itself. Inline scripts and styles are
 * allowed by hash, and the hashes are read from the built pages (src/integrations/site-files.ts):
 * the boot script, the speculation rules, the scripts Astro inlines, the cascade-layer order and
 * the font faces. So the policy names exactly the inline code the site ships, and nothing else.
 * contentSecurity checks the result.
 */
import { createHash } from 'node:crypto';
import { parse } from 'node-html-parser';

/** The longest line Cloudflare reads in _headers, header name and indentation included. */
export const HEADERS_LINE_LIMIT = 2000;

/** Every directive, and its sources before the build adds the inline hashes. */
export const DIRECTIVES: Readonly<Record<string, readonly string[]>> = {
  'default-src': ["'self'"],
  'script-src': ["'self'"],
  'script-src-attr': ["'none'"],
  'style-src': ["'self'"],
  // Expressive Code colors code with style attributes (`style="--0:#191816;--1:#EDEAE3"`), and
  // only Expressive Code may use them (contentSecurity).
  'style-src-attr': ["'unsafe-inline'"],
  // Expressive Code's stylesheet draws its copy icon from a data: SVG.
  'img-src': ["'self'", 'data:'],
  'font-src': ["'self'"],
  'connect-src': ["'self'"],
  'frame-src': ["'none'"],
  'object-src': ["'none'"],
  'base-uri': ["'none'"],
  'form-action': ["'none'"],
  'frame-ancestors': ["'none'"],
};

/** The script types a browser runs, and so checks against script-src. JSON-LD is data. */
const EXECUTED_TYPES = new Set([
  '',
  'module',
  'text/javascript',
  'application/javascript',
  'importmap',
  'speculationrules',
]);

/** Whether a <script> with this `type` attribute runs, rather than holding data. */
export function isExecuted(type: string | undefined): boolean {
  return EXECUTED_TYPES.has((type ?? '').trim().toLowerCase());
}

/** The quoted SHA-256 source that allows an inline script or style with this text. */
export function hashSource(text: string): string {
  return `'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`;
}

export interface InlineCode {
  /** Hash sources of the inline scripts a browser runs. */
  readonly scripts: readonly string[];
  /** Hash sources of the <style> elements. */
  readonly styles: readonly string[];
}

/** The inline scripts and styles of a built page, as hash sources. */
export function inlineCode(html: string): InlineCode {
  const root = parse(html);
  const scripts = root
    .querySelectorAll('script')
    .filter((script) => !script.hasAttribute('src') && isExecuted(script.getAttribute('type')))
    .map((script) => hashSource(script.rawText));
  const styles = root.querySelectorAll('style').map((style) => hashSource(style.rawText));
  return { scripts, styles };
}

/** The policy for a site whose pages hold `pages` inline code; hashes sorted, so builds agree. */
export function contentSecurityPolicy(pages: Iterable<InlineCode>): string {
  const scripts = new Set<string>();
  const styles = new Set<string>();
  for (const page of pages) {
    for (const hash of page.scripts) scripts.add(hash);
    for (const hash of page.styles) styles.add(hash);
  }
  const hashes: Readonly<Record<string, readonly string[]>> = {
    'script-src': [...scripts].sort(),
    'style-src': [...styles].sort(),
  };
  return Object.entries(DIRECTIVES)
    .map(([name, sources]) => [name, ...sources, ...(hashes[name] ?? [])].join(' '))
    .join('; ');
}

/** A policy's directives, by name. */
export function directivesOf(policy: string): Map<string, string[]> {
  const directives = new Map<string, string[]>();
  for (const part of policy.split(';')) {
    const [name, ...sources] = part.trim().split(/\s+/);
    if (name) directives.set(name.toLowerCase(), sources);
  }
  return directives;
}

const CSP_LINE = /^(\s+)Content-Security-Policy:\s*(.*)$/i;

/** The index of the Content-Security-Policy line in the `/*` rule of a _headers file's lines. */
function policyLine(lines: readonly string[]): number | undefined {
  const start = lines.findIndex((line) => line.trim() === '/*');
  if (start < 0) return undefined;
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    if (/^[^\s#]/.test(line)) return undefined; // the next rule begins
    if (CSP_LINE.test(line)) return index;
  }
  return undefined;
}

/** The Content-Security-Policy the `/*` rule of a _headers file sends, if it sends one. */
export function policyOf(headers: string): string | undefined {
  const lines = headers.split('\n');
  const index = policyLine(lines);
  return index === undefined ? undefined : CSP_LINE.exec(lines[index] ?? '')?.[2];
}

/**
 * The text of a _headers file with the `/*` rule's Content-Security-Policy set to `policy`.
 * Throws when that rule has no such line to replace, or when the line would be longer than
 * Cloudflare reads (it would drop the header, and every page would be served without a policy).
 */
export function withPolicy(headers: string, policy: string): string {
  const lines = headers.split('\n');
  const index = policyLine(lines);
  const indent = index === undefined ? undefined : CSP_LINE.exec(lines[index] ?? '')?.[1];
  if (index === undefined || indent === undefined) {
    throw new Error('public/_headers has no Content-Security-Policy line in its /* rule');
  }
  const line = `${indent}Content-Security-Policy: ${policy}`;
  if (line.length > HEADERS_LINE_LIMIT) {
    throw new Error(
      `the Content-Security-Policy line is ${line.length} characters; Cloudflare reads ${HEADERS_LINE_LIMIT}. Move an inline script or style into a file.`,
    );
  }
  lines[index] = line;
  return lines.join('\n');
}
