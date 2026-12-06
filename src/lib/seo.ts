/**
 * What Base.astro writes into every page's <head> for search engines and link previews, beyond
 * the title and description: the breadcrumb trail, the Open Graph image's text alternative, and
 * the speculation rules. The image itself is drawn after the build from the finished page
 * (src/og/), so it shows what the page shows.
 */
import { parse } from 'node-html-parser';
import { isCurrent, SECTIONS } from '../components/layout/navigation.ts';

export interface Crumb {
  readonly name: string;
  readonly path: string;
}

/** The text of the first <h1> in `html`, with its whitespace collapsed; '' when there is none. */
export function headingOf(html: string): string {
  return parse(html).querySelector('h1')?.text.replace(/\s+/g, ' ').trim() ?? '';
}

/**
 * Home, the page's section (unless the page is the section's own), `between` (the pages between
 * the section and this one, such as Nadira for /nadira/architecture), then the page itself.
 */
export function breadcrumbTrail(route: string, name: string, between: readonly Crumb[] = []) {
  const section = SECTIONS.find((item) => isCurrent(item, route));
  const trail: Crumb[] = [{ name: 'Home', path: '/' }];
  if (section && section.href !== route) trail.push({ name: section.label, path: section.href });
  return [...trail, ...between, { name, path: route }];
}

/** The Open Graph image's text alternative: the heading and the description it shows. */
export function cardAlt(heading: string, description: string): string {
  return `${heading}${/[.!?]$/.test(heading) ? '' : '.'} ${description}`;
}

/**
 * Speculation rules: fetch a page in the background once a reader shows intent (pointer down,
 * or a moment's hover), never prerender it, and never for files (feeds, images) or Open Graph
 * cards. Browsers without support ignore the block.
 */
export const SPECULATION_RULES = JSON.stringify({
  prefetch: [
    {
      source: 'document',
      where: {
        and: [
          { href_matches: '/*' },
          { not: { href_matches: '/*.*' } },
          { not: { selector_matches: '[rel~="nofollow"], [download]' } },
        ],
      },
      eagerness: 'moderate',
    },
  ],
});
