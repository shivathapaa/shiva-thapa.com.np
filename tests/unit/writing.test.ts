import { readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadContent } from '../../guards/lib/content.ts';
import type { ExternalArticle, Series } from '../../src/content/schemas.ts';
import { projectId } from '../../src/lib/projects.ts';
import {
  byTheme,
  byYear,
  featured,
  seriesParts,
  WRITING_THEMES,
  writingAbout,
  writingIndex,
} from '../../src/lib/writing.ts';

const series = new Map<string, Series>([['kmp', { title: 'KMP in Production' }]]);
const external = (publishedAt: string, title: string, part?: number): ExternalArticle => ({
  title,
  publishedAt,
  platform: 'devto',
  url: `https://dev.to/a/${title.toLowerCase()}`,
  alsoOn: [],
  projects: title === 'About Aalekh' ? ['aalekh'] : [],
  theme: title === 'Old' ? 'earlier-android' : 'kotlin-multiplatform-in-production',
  ...(title === 'Two' ? { featured: 1, summary: 'The second part, first in line.' } : {}),
  ...(title === 'One' ? { featured: 2 } : {}),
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

describe('writingAbout', () => {
  it('lists what was written about a project, newest first', () => {
    const index = writingIndex(
      [],
      [
        ['old', external('2026-01-01', 'About Aalekh')],
        ['other', external('2026-02-01', 'Something else')],
      ],
      series,
    );
    expect(writingAbout(index, 'aalekh').map((entry) => entry.id)).toEqual(['old']);
    expect(writingAbout(index, 'tallyo')).toEqual([]);
  });

  it('names only projects that exist', () => {
    const root = path.resolve(import.meta.dirname, '../..');
    const ids = new Set(
      readdirSync(path.join(root, 'src/content/projects'), { recursive: true })
        .map(String)
        .filter((file) => file.endsWith('.mdx'))
        .map((file) => projectId(file.split(path.sep).join('/'))),
    );
    for (const [id, article] of loadContent(root).externalArticles) {
      for (const project of article.projects)
        expect(ids, `${id} names ${project}`).toContain(project);
    }
  });
});

describe('featured and byTheme', () => {
  it('puts the featured articles in their places', () => {
    expect(featured(entries).map((entry) => entry.title)).toEqual(['Two', 'One']);
    expect(featured(entries)[0]?.summary).toBe('The second part, first in line.');
  });

  it('groups by theme in the order /writing shows them, leaving out empty themes', () => {
    expect(
      byTheme(entries).map((theme) => [theme.id, theme.entries.map((entry) => entry.title)]),
    ).toEqual([
      ['kotlin-multiplatform-in-production', ['Two', 'One']],
      ['earlier-android', ['Old']],
    ]);
  });

  it('files every committed article under a theme, and gives each theme articles', () => {
    const content = loadContent(path.resolve(import.meta.dirname, '../..'));
    const all = writingIndex([], content.externalArticles, content.series);
    const grouped = byTheme(all);
    expect(grouped.map((theme) => theme.id)).toEqual(WRITING_THEMES.map((theme) => theme.id));
    expect(grouped.flatMap((theme) => theme.entries)).toHaveLength(all.length);
    expect(featured(all).map((entry) => entry.featured)).toEqual([1, 2, 3, 4, 5]);
  });
});
