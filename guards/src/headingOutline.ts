import { parse, type HTMLElement } from 'node-html-parser';
import type { Finding, Guard, Page } from '../types.ts';

/** Elements inside which a <header> or <footer> stops being page-level. */
const SECTIONING = new Set(['article', 'aside', 'main', 'nav', 'section']);

const tagOf = (element: HTMLElement): string => element.rawTagName?.toLowerCase() ?? '';

function ancestors(element: HTMLElement): HTMLElement[] {
  const chain: HTMLElement[] = [];
  for (let node = element.parentNode; node; node = node.parentNode) chain.push(node);
  return chain;
}

/** False for elements that assistive technology never sees. */
function isExposed(element: HTMLElement): boolean {
  return [element, ...ancestors(element)].every(
    (node) =>
      tagOf(node) !== 'template' &&
      !node.hasAttribute?.('hidden') &&
      node.getAttribute?.('aria-hidden') !== 'true',
  );
}

const isPageLevel = (element: HTMLElement): boolean =>
  ancestors(element).every((node) => !SECTIONING.has(tagOf(node)));

function hasAccessibleName(heading: HTMLElement): boolean {
  if (heading.text.trim() !== '') return true;
  if ((heading.getAttribute('aria-label') ?? '').trim() !== '') return true;
  return heading
    .querySelectorAll('img[alt], svg[aria-label]')
    .some(
      (node) => (node.getAttribute('alt') ?? node.getAttribute('aria-label') ?? '').trim() !== '',
    );
}

/** Checks one page: one h1, no skipped levels, named headings, page landmarks. */
export function checkHeadingOutline(page: Page): Finding[] {
  const root = parse(page.html);
  // Meta-refresh redirect pages have no content to outline.
  if (root.querySelector('meta[http-equiv="refresh"]')) return [];

  const findings: Finding[] = [];
  const error = (message: string) => findings.push({ file: page.file, level: 'error', message });

  const headings = root.querySelectorAll('h1, h2, h3, h4, h5, h6').filter(isExposed);
  const h1Count = headings.filter((heading) => tagOf(heading) === 'h1').length;
  if (h1Count !== 1) error(`expected exactly one <h1>, found ${h1Count}`);

  let previous = 1;
  for (const heading of headings) {
    const level = Number(tagOf(heading).slice(1));
    const label = heading.text.trim().slice(0, 60);
    if (level > previous + 1) {
      error(`heading level skipped: <h${level}> "${label}" follows <h${previous}>`);
    }
    if (!hasAccessibleName(heading))
      error(`empty heading: <h${level}> has no text or accessible name`);
    previous = level;
  }

  const mains = root.querySelectorAll('main, [role="main"]').filter(isExposed);
  if (mains.length !== 1) error(`expected exactly one <main> landmark, found ${mains.length}`);

  const banner =
    root.querySelectorAll('header').some(isPageLevel) || root.querySelector('[role="banner"]');
  if (!banner) error('missing a page-level <header> (banner landmark)');

  const contentinfo =
    root.querySelectorAll('footer').some(isPageLevel) || root.querySelector('[role="contentinfo"]');
  if (!contentinfo) error('missing a page-level <footer> (contentinfo landmark)');

  return findings;
}

export const headingOutline: Guard = {
  name: 'headingOutline',
  description:
    'Exactly one <h1>, no skipped heading levels, no empty headings, and main, banner, and contentinfo landmarks.',
  run: ({ pages }) => pages.flatMap(checkHeadingOutline),
};
