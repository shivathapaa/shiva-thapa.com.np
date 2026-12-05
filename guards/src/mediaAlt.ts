import { ancestors, parse, type HTMLElement } from '../lib/html.ts';
import type { Finding, Guard, Page } from '../types.ts';

const FILE_NAME = /\.(?:png|jpe?g|gif|webp|avif|svg|heic)$/i;
const PLACEHOLDER = /^(?:image|img|photo|picture|screenshot|graphic|icon|logo|untitled)\s*\d*$/i;

const isHidden = (element: HTMLElement) =>
  [element, ...ancestors(element)].some(
    (node) => node.getAttribute?.('aria-hidden') === 'true' || node.hasAttribute?.('hidden'),
  );

/** The accessible name an SVG image gets from aria-label, aria-labelledby or its <title>. */
function svgName(svg: HTMLElement, root: HTMLElement): string {
  const label = svg.getAttribute('aria-label')?.trim();
  if (label) return label;
  const labelledBy = svg.getAttribute('aria-labelledby');
  if (labelledBy) {
    return labelledBy
      .split(/\s+/)
      .map((id) => root.querySelector(`[id="${id}"]`)?.text.trim() ?? '')
      .join(' ')
      .trim();
  }
  const title = svg.childNodes.find(
    (node): node is HTMLElement => (node as HTMLElement).rawTagName?.toLowerCase() === 'title',
  );
  return title?.text.trim() ?? '';
}

/**
 * Checks one page: every image has alt text, or `alt=""` when it is decoration, and the text is
 * not a file name or a placeholder; every SVG either is hidden from assistive technology or is
 * an image with a name.
 */
export function checkMediaAlt(page: Page): Finding[] {
  const findings: Finding[] = [];
  const error = (message: string) => findings.push({ file: page.file, level: 'error', message });
  const root = parse(page.html);

  for (const image of root.querySelectorAll('img')) {
    const source = image.getAttribute('src') ?? '(no src)';
    const alt = image.getAttribute('alt');
    if (alt === undefined) {
      error(`<img src="${source}"> has no alt: describe it, or use alt="" for decoration`);
    } else if (FILE_NAME.test(alt.trim()) || PLACEHOLDER.test(alt.trim())) {
      error(`<img src="${source}"> has alt="${alt}", which describes nothing`);
    }
  }

  for (const svg of root.querySelectorAll('svg')) {
    if (isHidden(svg) || ancestors(svg).some((node) => node.rawTagName?.toLowerCase() === 'svg')) {
      continue;
    }
    if (svg.getAttribute('role') !== 'img') {
      error('an <svg> is neither aria-hidden="true" nor role="img"');
    } else if (svgName(svg, root) === '') {
      error('an <svg role="img"> has no name: give it a <title> or aria-label');
    }
  }
  return findings;
}

export const mediaAlt: Guard = {
  name: 'mediaAlt',
  description: 'Every image and SVG has a text alternative or is marked as decoration.',
  run: ({ pages }) => pages.flatMap(checkMediaAlt),
};
