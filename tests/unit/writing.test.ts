import { describe, expect, it } from 'vitest';
import type { ExternalArticle, Series } from '../../src/content/schemas.ts';
import { byYear, seriesParts, writingIndex } from '../../src/lib/writing.ts';

const series = new Map<string, Series>([['kmp', { title: 'KMP in Production' }]]);
const external = (publishedAt: string, title: string, part?: number): ExternalArticle => ({
  title,
  publishedAt,
  platform: 'devto',
  url: `https://dev.to/a/${title.toLowerCase()}`,
  alsoOn: [],
  ...(part === undefined ? {} : { series: { id: 'kmp', part } }),
});

const entries = writingIndex(
  [{ id: 'here', title: 'Here', description: 'Written on this site.', publishedAt: '2026-12-01' }],
  new Map([
    ['one', external('2026-03-14', 'One', 1)],
    ['two', external('2026-03-14', 'Two', 2)],
    ['old', external('2024-05-02', 'Old')],
  ]),
  series,
);

describe('writingIndex', () => {
  it('merges both kinds, newest first; the same day goes by series part', () => {
    expect(entries.map((entry) => entry.id)).toEqual(['here', 'two', 'one', 'old']);
  });

  it('links internal articles here and external ones out', () => {
    expect(entries[0]?.href).toBe('/writing/here');
    expect(entries[0]?.platform).toBeUndefined();
    expect(entries[1]?.href).toBe('https://dev.to/a/two');
    expect(entries[1]?.series).toEqual({ id: 'kmp', title: 'KMP in Production', part: 2 });
  });

  it('fails on a series that does not exist', () => {
    const orphan = { ...external('2026-01-01', 'X'), series: { id: 'missing', part: 1 } };
    expect(() => writingIndex([], new Map([['x', orphan]]), series)).toThrow('no series "missing"');
  });
});

describe('seriesParts and byYear', () => {
  it('orders a series by part', () => {
    expect(seriesParts(entries, 'kmp').map((entry) => entry.id)).toEqual(['one', 'two']);
  });

  it('groups by year, newest year first', () => {
    expect(byYear(entries).map(([year, items]) => [year, items.length])).toEqual([
      [2026, 3],
      [2024, 1],
    ]);
  });
});
