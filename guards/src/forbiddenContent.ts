import path from 'node:path';
import { digest, readDenylist, wordRuns } from '../lib/denylist.ts';
import { parse, readableLines } from '../lib/html.ts';
import type { Finding, Guard, Page } from '../types.ts';

/** Shapes of private material, matched against the whole page source, attributes included. */
const PATTERNS: readonly { readonly pattern: RegExp; readonly what: string }[] = [
  {
    pattern:
      /\b(?:10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2})\b/g,
    what: 'a private IP address',
  },
  {
    pattern: /\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:internal|corp|lan|intranet|local)\b/gi,
    what: 'an internal host name',
  },
  { pattern: /(?<![\w.:/-])\/(?:Users|home)\/[\w.-]+/g, what: 'a local file path' },
  { pattern: /\b[A-Za-z]:\\Users\\/g, what: 'a local file path' },
  { pattern: /\bgit@[\w.-]+:/g, what: 'a git SSH remote' },
];

const EMAIL = /[\w.+-]+@(?:[\w-]+\.)+[a-z]{2,}\b/gi;
const IMAGE_NAME = /\.(?:png|jpe?g|gif|webp|avif|svg)$/i;

export interface Denylist {
  /** HMAC key; without it the digests cannot be checked. */
  readonly pepper: string | undefined;
  readonly digests: ReadonlySet<string>;
}

/**
 * Checks one page for private material: the shapes above, email addresses other than the
 * allowed ones, and, when a pepper is given, any run of up to four words whose digest is on the
 * denylist. A denylisted phrase is reported by digest only: the guard never knows the name.
 */
export function checkForbiddenContent(
  page: Page,
  allowedEmails: ReadonlySet<string>,
  denylist: Denylist,
): Finding[] {
  const findings: Finding[] = [];
  const error = (message: string) => findings.push({ file: page.file, level: 'error', message });

  for (const { pattern, what } of PATTERNS) {
    for (const [match] of page.html.matchAll(pattern)) error(`${what}: "${match}"`);
  }
  for (const [match] of page.html.matchAll(EMAIL)) {
    if (!IMAGE_NAME.test(match) && !allowedEmails.has(match.toLowerCase())) {
      error(`an email address that is not on the allowed list: "${match}"`);
    }
  }

  if (denylist.pepper !== undefined && denylist.digests.size > 0) {
    const root = parse(page.html);
    const texts = [
      ...readableLines(root, () => false),
      ...root
        .querySelectorAll('[alt], [title], [aria-label], meta[content]')
        .flatMap((element) =>
          ['alt', 'title', 'aria-label', 'content'].map((name) => element.getAttribute(name) ?? ''),
        ),
      ...root.querySelectorAll('title').map((element) => element.text),
    ];
    const reported = new Set<string>();
    for (const text of texts) {
      for (const run of wordRuns(text)) {
        const hash = digest(denylist.pepper, run);
        if (denylist.digests.has(hash) && !reported.has(hash)) {
          reported.add(hash);
          error(`a denylisted phrase appears (digest ${hash.slice(0, 12)}…)`);
        }
      }
    }
  }
  return findings;
}

/** The committed digests; SHIVA_SITE_DENYLIST_DIGESTS points a test run at a scratch copy. */
const denylistFile = () =>
  process.env['SHIVA_SITE_DENYLIST_DIGESTS'] ??
  path.resolve(import.meta.dirname, '..', 'denylist.hmac.json');

export const forbiddenContent: Guard = {
  name: 'forbiddenContent',
  description: 'No private hosts, paths, addresses, or denylisted names reach the site.',
  run: ({ pages, content }) => {
    const allowedEmails = new Set(
      [...content.person.values()].map((person) => person.email.toLowerCase()),
    );
    const { digests } = readDenylist(denylistFile());
    const denylist = {
      pepper: process.env['DENYLIST_PEPPER'] || undefined,
      digests: new Set(digests),
    };
    const findings = pages.flatMap((page) => checkForbiddenContent(page, allowedEmails, denylist));
    if (denylist.pepper === undefined && digests.length > 0) {
      findings.push({
        file: 'guards/denylist.hmac.json',
        origin: 'source',
        // A warning, not an error: Dependabot and fork pull requests run without repository
        // secrets, and the local pre-commit hook checks the plaintext list instead.
        level: 'warning',
        message: `${digests.length} denylist digests not checked: DENYLIST_PEPPER is not set`,
      });
    }
    return findings;
  },
};
