import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import {
  directivesOf,
  hashSource,
  HEADERS_LINE_LIMIT,
  isExecuted,
  policyOf,
} from '../../src/lib/csp.ts';
import { SITE_URL } from '../../src/lib/urls.ts';
import { parse, tagOf } from '../lib/html.ts';
import type { Finding, Guard, Page } from '../types.ts';

/**
 * The Content Security Policy that dist/_headers sends (src/lib/csp.ts) and the pages agree:
 *
 * - scripts and styles come from the site itself or are allowed by hash, nothing looser, and the
 *   header line fits in what Cloudflare reads;
 * - every inline script and style on every page is among the hashes;
 * - style attributes appear only in Expressive Code's code blocks, the one reason style-src-attr
 *   allows them;
 * - no inline event handler and no javascript: URL, which the policy refuses without a word;
 * - nothing loads from another origin, which the policy does not allow.
 */

/** Loading links: what the browser fetches for the page itself, not where a reader may go. */
const LOADING_RELS = new Set(['stylesheet', 'preload', 'modulepreload', 'icon', 'manifest']);

/** Elements and attributes that load something under the policy's fetch directives. */
const LOADS: readonly (readonly [string, string])[] = [
  ['script', 'src'],
  ['img', 'src'],
  ['img', 'srcset'],
  ['source', 'src'],
  ['source', 'srcset'],
  ['video', 'src'],
  ['video', 'poster'],
  ['audio', 'src'],
  ['track', 'src'],
  ['iframe', 'src'],
  ['embed', 'src'],
  ['object', 'data'],
];

/** URL-bearing attributes where a javascript: URL could hide. */
const URL_ATTRIBUTES = ['href', 'src', 'action', 'formaction', 'xlink:href'];

const ORIGIN = new URL(SITE_URL).origin;

/** The URLs in an attribute's value: one, or each candidate of a srcset. */
function urlsIn(attribute: string, value: string): string[] {
  if (attribute !== 'srcset') return [value];
  return value
    .split(',')
    .map((candidate) => candidate.trim().split(/\s+/)[0] ?? '')
    .filter((url) => url !== '');
}

/** Whether `url`, as written on the page at `route`, is fetched from another origin. */
function isForeign(url: string, route: string, tag: string): boolean {
  if (tag === 'img' && url.startsWith('data:')) return false; // img-src allows data:
  return new URL(url, `${SITE_URL}${route}`).origin !== ORIGIN;
}

/** What is wrong with the policy itself. */
export function checkPolicy(headers: string | undefined): Finding[] {
  const error = (message: string): Finding => ({ file: '_headers', level: 'error', message });
  const policy = headers === undefined ? undefined : policyOf(headers);
  if (policy === undefined) {
    return [error('no Content-Security-Policy in the /* rule; site-files writes it at build')];
  }
  const findings: Finding[] = [];
  const line = headers?.split('\n').find((text) => text.includes(policy)) ?? '';
  if (line.length > HEADERS_LINE_LIMIT) {
    findings.push(
      error(`the policy line is ${line.length} characters; Cloudflare reads ${HEADERS_LINE_LIMIT}`),
    );
  }
  const directives = directivesOf(policy);
  for (const name of ['script-src', 'style-src']) {
    const sources = directives.get(name);
    if (!sources) {
      findings.push(error(`the policy has no ${name}`));
      continue;
    }
    for (const source of sources.filter((item) => !/^'(?:self|sha256-[\w+/]+=*)'$/.test(item))) {
      findings.push(error(`${name} allows ${source}: only the site itself and hashes`));
    }
  }
  return findings;
}

/** What on `page` the policy `policy` would refuse, or allows only for Expressive Code. */
export function checkPage(page: Page, policy: string): Finding[] {
  const findings: Finding[] = [];
  const error = (message: string) => findings.push({ file: page.file, level: 'error', message });
  const directives = directivesOf(policy);
  const scripts = new Set(directives.get('script-src') ?? []);
  const styles = new Set(directives.get('style-src') ?? []);
  const root = parse(page.html);

  for (const script of root.querySelectorAll('script')) {
    const type = script.getAttribute('type') ?? '';
    if (script.hasAttribute('src') || !isExecuted(type)) continue;
    if (!scripts.has(hashSource(script.rawText))) {
      error(`an inline <script${type ? ` type="${type}"` : ''}> is not among script-src's hashes`);
    }
  }
  for (const style of root.querySelectorAll('style')) {
    if (!styles.has(hashSource(style.rawText))) {
      error(`an inline <style> is not among style-src's hashes`);
    }
  }

  for (const element of root.querySelectorAll('*')) {
    const tag = tagOf(element);
    const attributes = element.attributes;
    if ('style' in attributes && !element.closest('.expressive-code')) {
      error(
        `<${tag}> has a style attribute: only Expressive Code may use them; use a class and tokens`,
      );
    }
    for (const name of Object.keys(attributes)) {
      if (/^on/i.test(name)) {
        error(`<${tag} ${name}>: the policy refuses inline event handlers; listen in a script`);
      }
    }
    for (const name of URL_ATTRIBUTES) {
      if (/^\s*javascript:/i.test(attributes[name] ?? '')) {
        error(`<${tag} ${name}> holds a javascript: URL, which the policy refuses`);
      }
    }
    const rels = (attributes['rel'] ?? '').toLowerCase().split(/\s+/);
    const loads = LOADS.filter(([loading]) => loading === tag).map(([, attribute]) => attribute);
    if (tag === 'link' && rels.some((rel) => LOADING_RELS.has(rel))) loads.push('href');
    for (const attribute of loads) {
      for (const url of urlsIn(attribute, attributes[attribute] ?? '')) {
        if (isForeign(url, page.route, tag)) {
          error(
            `<${tag}> loads ${url}, from an origin the policy does not allow: allow that origin alone in src/lib/csp.ts and name it on /colophon`,
          );
        }
      }
    }
  }
  return findings;
}

export const contentSecurity: Guard = {
  name: 'contentSecurity',
  description:
    'The Content Security Policy allows scripts and styles only from the site or by hash, covers every inline one, and nothing on a page needs more.',
  run({ distDir, pages }) {
    const file = path.join(distDir, '_headers');
    const headers = existsSync(file) ? readFileSync(file, 'utf8') : undefined;
    const policy = headers === undefined ? undefined : policyOf(headers);
    const findings = checkPolicy(headers);
    return policy === undefined
      ? findings
      : [...findings, ...pages.flatMap((page) => checkPage(page, policy))];
  },
};
