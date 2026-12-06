// HTML helpers shared by the guards: element names, ancestry and the readable text of a page.

import { HTMLElement, Node, NodeType, parse } from 'node-html-parser';

export { parse };
export type { HTMLElement };

export const tagOf = (element: HTMLElement): string => element.rawTagName?.toLowerCase() ?? '';

export function ancestors(element: HTMLElement): HTMLElement[] {
  const chain: HTMLElement[] = [];
  for (let node = element.parentNode; node; node = node.parentNode) chain.push(node);
  return chain;
}

/** Elements that start a new line of text when the page is read. */
const BLOCKS = new Set([
  'address',
  'article',
  'aside',
  'blockquote',
  'body',
  'br',
  'caption',
  'dd',
  'details',
  'dialog',
  'div',
  'dl',
  'dt',
  'fieldset',
  'figcaption',
  'figure',
  'footer',
  'form',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hr',
  'li',
  'main',
  'nav',
  'ol',
  'p',
  'section',
  'summary',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'tr',
  'ul',
]);

/** Never read as text. */
const SILENT = new Set(['script', 'style', 'template', 'noscript', 'head']);

/**
 * The text of `root` as lines: one line per block, with every element `skip` accepts replaced by
 * a single "␟" so no match can run across it.
 */
export function readableLines(
  root: HTMLElement,
  skip: (element: HTMLElement) => boolean,
): string[] {
  const parts: string[] = [];
  const visit = (node: Node) => {
    if (node.nodeType === NodeType.TEXT_NODE) {
      parts.push(node.text);
      return;
    }
    if (!(node instanceof HTMLElement)) return;
    const tag = tagOf(node);
    if (SILENT.has(tag)) return;
    if (skip(node)) {
      parts.push(' ␟ ');
      return;
    }
    const block = BLOCKS.has(tag);
    if (block) parts.push('\n');
    for (const child of node.childNodes) visit(child);
    if (block) parts.push('\n');
  };
  visit(root);
  return parts
    .join('')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line !== '');
}

/** Whether search engines may index the page: it has no `<meta name="robots">` with noindex. */
export function isIndexable(root: HTMLElement): boolean {
  const robots = root.querySelector('meta[name="robots"]')?.getAttribute('content') ?? '';
  return !/\bnoindex\b/i.test(robots);
}
