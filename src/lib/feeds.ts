/**
 * The site's feeds, RSS 2.0, Atom and JSON Feed 1.1, of the articles published here. Articles
 * published elsewhere link out from /writing and are in their platforms' own feeds, so these
 * list only what this site publishes; until the first article lands here, they are valid and
 * empty. Built by src/pages/feed.xml.ts, atom.xml.ts and feed.json.ts.
 */
import { escapeXml } from './sitemap.ts';
import { absoluteUrl, SITE_URL } from './urls.ts';

export interface FeedItem {
  /** The article's path on this site. */
  readonly path: string;
  readonly title: string;
  readonly summary: string;
  /** YYYY-MM-DD, as in content. */
  readonly published: string;
  readonly updated?: string;
}

export const FEED = {
  title: 'Shiva Thapa',
  description:
    'Articles by Shiva Thapa on Kotlin Multiplatform, Compose Multiplatform, Android, and the libraries he maintains.',
  home: absoluteUrl('/writing'),
  author: { name: 'Shiva Thapa', url: SITE_URL },
} as const;

export const FEED_PATHS = { rss: '/feed.xml', atom: '/atom.xml', json: '/feed.json' } as const;

/** A content date as an RFC 3339 instant: the start of that day, UTC. */
const instant = (date: string) => `${date}T00:00:00Z`;

const newestFirst = (items: readonly FeedItem[]) =>
  [...items].sort((a, b) => b.published.localeCompare(a.published));

export function rssFeed(items: readonly FeedItem[]): string {
  const entries = newestFirst(items).map((item) => {
    const url = escapeXml(absoluteUrl(item.path));
    return [
      '    <item>',
      `      <title>${escapeXml(item.title)}</title>`,
      `      <link>${url}</link>`,
      `      <guid isPermaLink="true">${url}</guid>`,
      `      <pubDate>${new Date(instant(item.published)).toUTCString()}</pubDate>`,
      `      <description>${escapeXml(item.summary)}</description>`,
      '    </item>',
    ].join('\n');
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    `    <title>${escapeXml(FEED.title)}</title>`,
    `    <link>${FEED.home}</link>`,
    `    <description>${escapeXml(FEED.description)}</description>`,
    '    <language>en-us</language>',
    `    <atom:link href="${SITE_URL}${FEED_PATHS.rss}" rel="self" type="application/rss+xml"/>`,
    ...entries,
    '  </channel>',
    '</rss>',
    '',
  ].join('\n');
}

/** Atom needs the time the feed last changed: the newest entry's, or `built` with none yet. */
export function atomFeed(items: readonly FeedItem[], built: Date): string {
  const sorted = newestFirst(items);
  const changed = sorted
    .map((item) => item.updated ?? item.published)
    .sort()
    .at(-1);
  const updated = changed ? instant(changed) : `${built.toISOString().slice(0, 10)}T00:00:00Z`;
  const entries = sorted.map((item) => {
    const url = escapeXml(absoluteUrl(item.path));
    return [
      '  <entry>',
      `    <id>${url}</id>`,
      `    <title>${escapeXml(item.title)}</title>`,
      `    <link rel="alternate" type="text/html" href="${url}"/>`,
      `    <published>${instant(item.published)}</published>`,
      `    <updated>${instant(item.updated ?? item.published)}</updated>`,
      `    <summary>${escapeXml(item.summary)}</summary>`,
      '  </entry>',
    ].join('\n');
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="en-US">',
    `  <id>${FEED.home}</id>`,
    `  <title>${escapeXml(FEED.title)}</title>`,
    `  <subtitle>${escapeXml(FEED.description)}</subtitle>`,
    `  <updated>${updated}</updated>`,
    `  <link rel="self" type="application/atom+xml" href="${SITE_URL}${FEED_PATHS.atom}"/>`,
    `  <link rel="alternate" type="text/html" href="${FEED.home}"/>`,
    '  <author>',
    `    <name>${escapeXml(FEED.author.name)}</name>`,
    `    <uri>${FEED.author.url}</uri>`,
    '  </author>',
    ...entries,
    '</feed>',
    '',
  ].join('\n');
}

export function jsonFeed(items: readonly FeedItem[]): string {
  const feed = {
    version: 'https://jsonfeed.org/version/1.1',
    title: FEED.title,
    home_page_url: FEED.home,
    feed_url: `${SITE_URL}${FEED_PATHS.json}`,
    description: FEED.description,
    language: 'en-US',
    authors: [{ name: FEED.author.name, url: FEED.author.url }],
    items: newestFirst(items).map((item) => ({
      id: absoluteUrl(item.path),
      url: absoluteUrl(item.path),
      title: item.title,
      summary: item.summary,
      // JSON Feed asks every item for content; until feeds carry whole articles, the summary.
      content_text: item.summary,
      date_published: instant(item.published),
      ...(item.updated ? { date_modified: instant(item.updated) } : {}),
    })),
  };
  return `${JSON.stringify(feed, null, 2)}\n`;
}
