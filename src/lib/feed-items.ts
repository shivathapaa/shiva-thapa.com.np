/**
 * The articles published here, as feed items. Pages only: it reads the content collections.
 */
import type { FeedItem } from './feeds.ts';
import { writing } from './site-content.ts';

export async function feedItems(): Promise<FeedItem[]> {
  return (await writing())
    .filter((entry) => entry.platform === undefined)
    .map((entry) => ({
      path: entry.href,
      title: entry.title,
      summary: entry.description ?? '',
      published: entry.publishedAt,
    }));
}
