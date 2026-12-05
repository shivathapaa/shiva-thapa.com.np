import {
  isInstallable,
  isStoreListing,
  listingKey,
  productChannels,
} from '../../src/lib/availability.ts';
import type { SiteContent } from '../lib/content.ts';
import { parse } from '../lib/html.ts';
import type { Finding, Guard, Page } from '../types.ts';

export interface StoreAllowances {
  /** Listings a page may link to: live or beta channels (products and work), store facts, the
   * developer page. */
  readonly linkable: ReadonlySet<string>;
  /** Listings JSON-LD may offer: live channels only. */
  readonly offerable: ReadonlySet<string>;
}

/** Collects every store listing the content vouches for, as listing keys. */
export function storeAllowances(content: SiteContent): StoreAllowances {
  const linkable = new Set<string>();
  const offerable = new Set<string>();
  const work = [...content.projects.values()].flatMap((project) =>
    project.kind === 'work' ? project.availability : [],
  );
  for (const channel of [...[...content.products.values()].flatMap(productChannels), ...work]) {
    if (!isInstallable(channel)) continue;
    linkable.add(listingKey(channel.url));
    if (channel.status === 'live') offerable.add(listingKey(channel.url));
  }
  for (const fact of content.facts.values()) {
    if (fact.status === 'verified' && fact.source.type === 'store') {
      linkable.add(listingKey(fact.source.url));
    }
  }
  for (const link of content.links.values()) {
    if (link.kind === 'store') linkable.add(listingKey(link.url));
  }
  return { linkable, offerable };
}

/** Every `offers` value anywhere in a JSON-LD document, flattened. */
function offersIn(value: unknown): unknown[] {
  if (Array.isArray(value)) return value.flatMap(offersIn);
  if (typeof value !== 'object' || value === null) return [];
  const found: unknown[] = [];
  for (const [key, child] of Object.entries(value)) {
    if (key === 'offers') found.push(...(Array.isArray(child) ? child : [child]));
    else found.push(...offersIn(child));
  }
  return found;
}

/**
 * Checks one page: every store link is to a listing the content says is live or in beta, and
 * every JSON-LD offer is for a live listing.
 */
export function checkStoreLinks(page: Page, allowed: StoreAllowances): Finding[] {
  const findings: Finding[] = [];
  const error = (message: string) => findings.push({ file: page.file, level: 'error', message });
  const root = parse(page.html);

  for (const anchor of root.querySelectorAll('a[href]')) {
    const href = anchor.getAttribute('href') ?? '';
    if (isStoreListing(href) && !allowed.linkable.has(listingKey(href))) {
      error(`store link ${href}: no live or beta availability, store fact or store link names it`);
    }
  }

  for (const script of root.querySelectorAll('script[type="application/ld+json"]')) {
    let data: unknown;
    try {
      data = JSON.parse(script.text);
    } catch {
      error('a JSON-LD script does not parse');
      continue;
    }
    for (const offer of offersIn(data)) {
      const url = (offer as { url?: unknown } | null)?.url;
      if (typeof url !== 'string') error('a JSON-LD offer has no url to check');
      else if (!allowed.offerable.has(listingKey(url))) {
        error(`JSON-LD offers ${url}, which is not a live channel`);
      }
    }
  }
  return findings;
}

export const storeLinksLiveOnly: Guard = {
  name: 'storeLinksLiveOnly',
  description: 'Store links and offers exist only for released channels.',
  run: ({ pages, content }) => {
    const allowed = storeAllowances(content);
    return pages.flatMap((page) => checkStoreLinks(page, allowed));
  },
};
