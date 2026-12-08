/**
 * What a page's Open Graph card says, read from the built page itself: its <h1>, its meta
 * description, the room its content sits in, and the breadcrumbs between Home and the page. So a
 * card can never disagree with its page, and no second list of titles exists to drift.
 */
import { parse, type HTMLElement } from 'node-html-parser';
import type { Room } from '../lib/tokens.ts';

export interface Card {
  /** Where the page sits: "Work", "Products · Nadira"; '' for pages at the top. */
  readonly kicker: string;
  readonly title: string;
  readonly description: string;
  readonly room: Room;
}

/** Whether a built page asks to stay out of search results (and so gets no card). */
export function isNoindex(root: HTMLElement): boolean {
  const robots = root.querySelector('meta[name="robots"]')?.getAttribute('content') ?? '';
  return /\bnoindex\b/i.test(robots);
}

/** The names in the page's BreadcrumbList, Home first. */
function breadcrumbNames(root: HTMLElement): string[] {
  for (const script of root.querySelectorAll('script[type="application/ld+json"]')) {
    const data = JSON.parse(script.text) as {
      '@type'?: string;
      itemListElement?: { name?: string }[];
    };
    if (data['@type'] === 'BreadcrumbList') {
      return (data.itemListElement ?? []).map((item) => item.name ?? '');
    }
  }
  return [];
}

const ROOMS: readonly Room[] = ['nadira', 'tallyo'];

/** The card for a built page, or undefined when the page is not indexed. */
export function cardOf(html: string): Card | undefined {
  const root = parse(html);
  if (isNoindex(root)) return undefined;
  const title = root.querySelector('h1')?.text.replace(/\s+/g, ' ').trim() ?? '';
  const description = root.querySelector('meta[name="description"]')?.getAttribute('content');
  if (title === '' || !description) throw new Error('a page to index has no <h1> or description');
  const room = root.querySelector('main')?.getAttribute('data-room');
  return {
    kicker: breadcrumbNames(root).slice(1, -1).join(' · '),
    title,
    description,
    room: ROOMS.find((candidate) => candidate === room) ?? 'house',
  };
}

/** The title's size in pixels: large for a name, smaller as the title grows (the expanded face
 * runs wide, so these sit below a serif's). */
export function titleSize(title: string): number {
  if (title.length <= 20) return 92;
  if (title.length <= 40) return 72;
  if (title.length <= 70) return 58;
  return 50;
}
