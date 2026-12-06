import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { isIndexable, parse } from '../lib/html.ts';
import type { Finding, Guard } from '../types.ts';

/**
 * Published addresses keep working. Every URL in guards/url-contract.txt answers, with its page
 * or file or through a redirect; every redirect in _redirects is a 301 to something that exists;
 * and /nadira/* holds only Nadira's own pages (architecture, changelog, features, docs), so the
 * whole namespace can move to a Nadira subdomain with one rule one day.
 */

export const CONTRACT_FILE = 'guards/url-contract.txt';

/** The pages Nadira's namespace may hold. */
export const NADIRA_PAGES =
  /^\/nadira(?:\/(?:architecture|changelog(?:\.xml)?|features|docs(?:\/.+)?))?$/;

export interface Redirect {
  readonly from: string;
  readonly to: string;
  readonly status: string | undefined;
  readonly line: number;
}

/** The rules of a Cloudflare `_redirects` file; comments and blank lines skipped. */
export function parseRedirects(text: string): Redirect[] {
  return text.split('\n').flatMap((raw, index) => {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) return [];
    const [from = '', to = '', status] = line.split(/\s+/);
    return [{ from, to, status, line: index + 1 }];
  });
}

/** The URL lines of the contract. */
export function parseContract(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));
}

/** A redirect's source as a pattern: `/blog/*` matches /blog and everything under it. */
function matches(redirect: Redirect, url: string): boolean {
  if (!redirect.from.endsWith('/*')) return redirect.from === url;
  const prefix = redirect.from.slice(0, -2);
  return url === prefix || url.startsWith(`${prefix}/`);
}

/** Where a redirect leads, without its placeholders: `/writing/:splat` → /writing. */
const targetOf = (redirect: Redirect) => redirect.to.replace(/\/(?::splat|\*)$/, '') || '/';

export interface ContractInput {
  readonly contract: readonly string[];
  readonly redirects: readonly Redirect[];
  /** The routes of the built pages, and which of them are indexed. */
  readonly pages: readonly { readonly route: string; readonly indexable: boolean }[];
  /** Whether a URL path is a page or a file in the build. */
  readonly exists: (url: string) => boolean;
}

export function checkUrlContract({ contract, redirects, pages, exists }: ContractInput): Finding[] {
  const findings: Finding[] = [];
  const problem = (file: string, level: Finding['level'], message: string) =>
    findings.push({ file, level, message, origin: 'source' });

  for (const redirect of redirects) {
    const where = `line ${redirect.line}: ${redirect.from}`;
    if (redirect.to === '' || !redirect.from.startsWith('/')) {
      problem('public/_redirects', 'error', `${where} is not a "from to 301" rule`);
      continue;
    }
    if (redirect.status !== '301') {
      problem('public/_redirects', 'error', `${where} must say 301: a moved page moves for good`);
    }
    if (redirect.from.startsWith('/nadira/') || redirect.from === '/nadira') {
      problem(
        'public/_redirects',
        'error',
        `${where} claims /nadira, which is kept for Nadira's pages`,
      );
    }
    if (redirect.to.startsWith('/') && !exists(targetOf(redirect))) {
      problem(
        'public/_redirects',
        'error',
        `${where} leads to ${redirect.to}, which does not exist`,
      );
    }
  }

  for (const url of contract) {
    if (exists(url)) continue;
    const redirect = redirects.find((candidate) => matches(candidate, url));
    if (!redirect) {
      problem(
        CONTRACT_FILE,
        'error',
        `${url} no longer answers: restore it, or add a 301 in public/_redirects`,
      );
    } else if (redirect.to.startsWith('/') && !exists(targetOf(redirect))) {
      problem(CONTRACT_FILE, 'error', `${url} redirects to ${redirect.to}, which does not exist`);
    }
  }

  const promised = new Set(contract);
  for (const page of pages) {
    if (page.route.startsWith('/nadira') && !NADIRA_PAGES.test(page.route)) {
      problem(
        CONTRACT_FILE,
        'error',
        `${page.route} is in /nadira, which holds only Nadira's architecture, changelog, features and docs`,
      );
    }
    if (page.indexable && !promised.has(page.route)) {
      problem(
        CONTRACT_FILE,
        'warning',
        `${page.route} is published but not in the contract: add it, so it keeps answering`,
      );
    }
  }
  return findings;
}

/** Whether `url` is a page or file in `distDir` (pages are served without .html). */
export function existsIn(distDir: string): (url: string) => boolean {
  return (url) => {
    const file = path.join(distDir, ...url.split('/'));
    if (url === '/') return existsSync(path.join(distDir, 'index.html'));
    return (
      (path.extname(url) !== '' && existsSync(file)) ||
      existsSync(`${file}.html`) ||
      existsSync(path.join(file, 'index.html'))
    );
  };
}

export const urlContract: Guard = {
  name: 'urlContract',
  description:
    'Every URL in the contract still answers, every redirect is a 301 to something that exists, and /nadira/* holds only Nadira’s own pages.',
  run({ distDir, pages }) {
    const root = path.resolve(import.meta.dirname, '..', '..');
    const redirectsFile = path.join(distDir, '_redirects');
    return checkUrlContract({
      contract: parseContract(readFileSync(path.join(root, CONTRACT_FILE), 'utf8')),
      redirects: existsSync(redirectsFile)
        ? parseRedirects(readFileSync(redirectsFile, 'utf8'))
        : [],
      pages: pages.map((page) => ({ route: page.route, indexable: isIndexable(parse(page.html)) })),
      exists: existsIn(distDir),
    });
  },
};
