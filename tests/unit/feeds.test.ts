import { describe, expect, it } from 'vitest';
import { atomFeed, jsonFeed, rssFeed, type FeedItem } from '../../src/lib/feeds.ts';

const items: FeedItem[] = [
  {
    path: '/writing/older',
    title: 'Older',
    summary: 'First.',
    published: '2026-12-01',
  },
  {
    path: '/writing/rules',
    title: 'Rules <that> fail & build',
    summary: 'Guards "as code".',
    published: '2026-12-20',
    updated: '2026-12-22',
  },
];
const built = new Date('2026-12-05T10:30:00Z');

describe('RSS', () => {
  it('lists items newest first, escaped, with RFC 822 dates', () => {
    const xml = rssFeed(items);
    expect(xml.indexOf('rules')).toBeLessThan(xml.indexOf('older'));
    expect(xml).toContain('<title>Rules &lt;that&gt; fail &amp; build</title>');
    expect(xml).toContain('<pubDate>Sun, 20 Dec 2026 00:00:00 GMT</pubDate>');
    expect(xml).toContain(
      '<guid isPermaLink="true">https://shiva-thapa.com.np/writing/rules</guid>',
    );
    expect(xml).toContain('<description>Guards &quot;as code&quot;.</description>');
  });

  it('is a valid channel with no items yet', () => {
    const xml = rssFeed([]);
    expect(xml).not.toContain('<item>');
    expect(xml).toMatch(/<channel>[\s\S]*<title>[\s\S]*<link>[\s\S]*<description>/);
    expect(xml).toContain('rel="self"');
  });
});

describe('Atom', () => {
  it('is as recent as its newest change', () => {
    const xml = atomFeed(items, built);
    expect(xml).toContain('<updated>2026-12-22T00:00:00Z</updated>\n  <link rel="self"');
    expect(xml).toContain('<published>2026-12-20T00:00:00Z</published>');
    expect(xml).toContain('<id>https://shiva-thapa.com.np/writing/older</id>');
  });

  it('dates an empty feed by the build', () => {
    expect(atomFeed([], built)).toContain('<updated>2026-12-05T00:00:00Z</updated>');
  });
});

describe('JSON Feed', () => {
  it('gives every item an id and content, as version 1.1 asks', () => {
    const feed = JSON.parse(jsonFeed(items)) as {
      version: string;
      items: Record<string, string>[];
    };
    expect(feed.version).toBe('https://jsonfeed.org/version/1.1');
    expect(feed.items.map((item) => item['id'])).toEqual([
      'https://shiva-thapa.com.np/writing/rules',
      'https://shiva-thapa.com.np/writing/older',
    ]);
    expect(feed.items[0]).toMatchObject({
      content_text: 'Guards "as code".',
      date_published: '2026-12-20T00:00:00Z',
      date_modified: '2026-12-22T00:00:00Z',
    });
    expect(feed.items[1]).not.toHaveProperty('date_modified');
  });

  it('has an empty item list before the first article', () => {
    expect(JSON.parse(jsonFeed([]))).toMatchObject({ items: [] });
  });
});
