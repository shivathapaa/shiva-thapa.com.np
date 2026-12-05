import { parse } from '../lib/html.ts';
import type { Finding, Guard, Page } from '../types.ts';

/** `https://a.b/c/` and `https://a.b/c` are the same page. */
const sameUrl = (href: string) => href.replace(/\/$/, '');

/**
 * Checks one page: a link that opens a new tab says rel="noopener", nothing is linked over plain
 * http, and rel="me" points only at my own pages (src/content/links.yaml).
 */
export function checkExternalLinks(page: Page, ownPages: ReadonlySet<string>): Finding[] {
  const findings: Finding[] = [];
  const error = (message: string) => findings.push({ file: page.file, level: 'error', message });

  for (const element of parse(page.html).querySelectorAll('a[href], link[href], area[href]')) {
    const href = element.getAttribute('href') ?? '';
    const rel = (element.getAttribute('rel') ?? '').toLowerCase().split(/\s+/);
    if (element.getAttribute('target') === '_blank' && !rel.includes('noopener')) {
      error(`${href} opens a new tab without rel="noopener"`);
    }
    if (/^http:\/\//i.test(href)) error(`${href} is plain http: link over https`);
    if (rel.includes('me') && !ownPages.has(sameUrl(href))) {
      error(`rel="me" on ${href}, which is not in src/content/links.yaml`);
    }
  }
  return findings;
}

export const externalLinks: Guard = {
  name: 'externalLinks',
  description: 'Outbound links are https, new tabs are isolated, rel="me" is only ours.',
  run: ({ pages, content }) => {
    const ownPages = new Set([...content.links.values()].map((link) => sameUrl(link.url)));
    return pages.flatMap((page) => checkExternalLinks(page, ownPages));
  },
};
