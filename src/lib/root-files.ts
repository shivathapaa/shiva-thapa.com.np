/**
 * The plain-text files at the root of the site: robots.txt, /.well-known/security.txt (RFC 9116)
 * and humans.txt. Built by endpoints in src/pages/ from the site's own data.
 */
import type { Person } from '../content/schemas.ts';
import { SITEMAP_INDEX_PATH } from './sitemap.ts';
import { SITE_URL } from './urls.ts';

/** How long a security.txt stays valid after a build (RFC 9116 asks for less than a year). */
export const SECURITY_TXT_DAYS = 180;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Every crawler may read everything; the sitemap lists the pages worth indexing. */
export function robotsTxt(): string {
  return `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}${SITEMAP_INDEX_PATH}\n`;
}

/** Where to report a security problem, valid for SECURITY_TXT_DAYS from `built`. */
export function securityTxt(email: string, built: Date): string {
  const midnight = Date.UTC(built.getUTCFullYear(), built.getUTCMonth(), built.getUTCDate());
  const expires = new Date(midnight + SECURITY_TXT_DAYS * DAY_MS).toISOString();
  return [
    `Contact: mailto:${email}`,
    `Expires: ${expires}`,
    'Preferred-Languages: en',
    `Canonical: ${SITE_URL}/.well-known/security.txt`,
    '',
  ].join('\n');
}

/** Who made the site, and with what (humanstxt.org). */
export function humansTxt(person: Person): string {
  return [
    '/* TEAM */',
    `Design, code, and words: ${person.name}`,
    `Site: ${SITE_URL}`,
    `Contact: ${SITE_URL}/contact`,
    `From: ${person.locality}, ${person.country}`,
    '',
    '/* SITE */',
    'Language: English (American)',
    'Standards: HTML, CSS, JSON-LD, RSS, Atom, JSON Feed',
    'Software: Astro, Expressive Code, elkjs, Satori, resvg',
    'Typefaces: Literata, JetBrains Mono, Anek Latin, Tiro Devanagari Hindi',
    `Colophon: ${SITE_URL}/colophon`,
    '',
  ].join('\n');
}
