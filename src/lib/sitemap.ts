/**
 * The sitemap (sitemaps.org protocol): one list of the pages search engines may index, and the
 * index that robots.txt points to. Written after the build from the pages themselves
 * (src/integrations/site-files.ts); seoCompleteness checks that it lists exactly those pages.
 */
import { SITE_URL } from './urls.ts';

const XMLNS = 'http://www.sitemaps.org/schemas/sitemap/0.9';

export const SITEMAP_PATH = '/sitemap.xml';
export const SITEMAP_INDEX_PATH = '/sitemap-index.xml';

/** Text for an XML element or attribute. */
export function escapeXml(text: string): string {
  return text.replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char]!,
  );
}

/** A sitemap of `urls` (absolute), in the order given. */
export function sitemapXml(urls: readonly string[]): string {
  const entries = urls.map((url) => `  <url><loc>${escapeXml(url)}</loc></url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="${XMLNS}">\n${entries}\n</urlset>\n`;
}

/** The sitemap index: this site has a single sitemap. */
export function sitemapIndexXml(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="${XMLNS}">\n  <sitemap><loc>${SITE_URL}${SITEMAP_PATH}</loc></sitemap>\n</sitemapindex>\n`;
}
