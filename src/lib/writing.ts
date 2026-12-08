/**
 * One list of everything written: articles published here and articles published elsewhere.
 * External entries link out and never get a page of their own; series parts are numbered on the
 * entries, so a series reads in order whatever the publication dates.
 */
import type { ExternalArticle, Series, WritingPlatform, WritingTheme } from '../content/schemas.ts';

export const WRITING_PLATFORM_NAMES: Readonly<Record<WritingPlatform, string>> = {
  medium: 'Medium',
  devto: 'dev.to',
};

/** The themes /writing groups articles under, in the order it shows them. */
export const WRITING_THEMES: readonly { readonly id: WritingTheme; readonly title: string }[] = [
  { id: 'kotlin-multiplatform-in-production', title: 'Kotlin Multiplatform in production' },
  { id: 'architecture', title: 'Architecture you can enforce' },
  { id: 'libraries-and-tools', title: 'Libraries and developer tools' },
  { id: 'earlier-android', title: 'Earlier Android notes' },
];

/** An article written here, as the index needs it. */
export interface InternalArticle {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly publishedAt: string;
  readonly series?: { readonly id: string; readonly part: number };
  readonly projects?: readonly string[];
  readonly summary?: string;
  readonly featured?: number;
  readonly theme?: WritingTheme;
}

export interface WritingEntry {
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  readonly publishedAt: string;
  /** A path on this site, or the external URL. */
  readonly href: string;
  /** Where the linked copy lives; absent for an article published here. */
  readonly platform?: WritingPlatform;
  readonly alsoOn: readonly { readonly platform: WritingPlatform; readonly url: string }[];
  readonly series?: { readonly id: string; readonly title: string; readonly part: number };
  /** The projects it is about. */
  readonly projects: readonly string[];
  /** What a reader gets from it, in my words. */
  readonly summary?: string;
  /** Its place among the featured articles, 1 first. */
  readonly featured?: number;
  readonly theme?: WritingTheme;
}

function seriesOf(
  series: ReadonlyMap<string, Series>,
  part: { id: string; part: number } | undefined,
): WritingEntry['series'] {
  if (!part) return undefined;
  const found = series.get(part.id);
  if (!found) throw new Error(`no series "${part.id}" in src/content/series.yaml`);
  return { id: part.id, title: found.title, part: part.part };
}

/** Newest first; the same day goes by series part, then title. */
function compare(a: WritingEntry, b: WritingEntry): number {
  return (
    b.publishedAt.localeCompare(a.publishedAt) ||
    (b.series?.part ?? 0) - (a.series?.part ?? 0) ||
    a.title.localeCompare(b.title)
  );
}

export function writingIndex(
  internal: readonly InternalArticle[],
  external: Iterable<readonly [string, ExternalArticle]>,
  series: ReadonlyMap<string, Series>,
): WritingEntry[] {
  const entries: WritingEntry[] = internal.map((article) => {
    const part = seriesOf(series, article.series);
    return {
      id: article.id,
      title: article.title,
      description: article.description,
      publishedAt: article.publishedAt,
      href: `/writing/${article.id}`,
      alsoOn: [],
      projects: article.projects ?? [],
      ...(part ? { series: part } : {}),
      ...(article.summary === undefined ? {} : { summary: article.summary }),
      ...(article.featured === undefined ? {} : { featured: article.featured }),
      ...(article.theme === undefined ? {} : { theme: article.theme }),
    };
  });
  for (const [id, article] of external) {
    const part = seriesOf(series, article.series);
    entries.push({
      id,
      title: article.title,
      ...(article.description === undefined ? {} : { description: article.description }),
      publishedAt: article.publishedAt,
      href: article.url,
      platform: article.platform,
      alsoOn: article.alsoOn,
      projects: article.projects,
      ...(part ? { series: part } : {}),
      ...(article.summary === undefined ? {} : { summary: article.summary }),
      ...(article.featured === undefined ? {} : { featured: article.featured }),
      theme: article.theme,
    });
  }
  return entries.sort(compare);
}

/** The parts of one series, first part first. */
export function seriesParts(entries: readonly WritingEntry[], seriesId: string): WritingEntry[] {
  return entries
    .filter((entry) => entry.series?.id === seriesId)
    .sort((a, b) => (a.series?.part ?? 0) - (b.series?.part ?? 0));
}

/** Entries grouped by year of publication, newest year first. */
export function byYear(entries: readonly WritingEntry[]): [number, WritingEntry[]][] {
  const years = new Map<number, WritingEntry[]>();
  for (const entry of [...entries].sort(compare)) {
    const year = Number(entry.publishedAt.slice(0, 4));
    years.set(year, [...(years.get(year) ?? []), entry]);
  }
  return [...years.entries()].sort(([a], [b]) => b - a);
}

/** What has been written about a project, newest first. */
export function writingAbout(entries: readonly WritingEntry[], project: string): WritingEntry[] {
  return entries.filter((entry) => entry.projects.includes(project));
}

/** The featured articles in their places, first place first. */
export function featured(entries: readonly WritingEntry[]): WritingEntry[] {
  return entries
    .filter((entry) => entry.featured !== undefined)
    .sort((a, b) => (a.featured ?? 0) - (b.featured ?? 0));
}

/** Entries grouped by theme, in the order /writing shows the themes, newest first in each. */
export function byTheme(
  entries: readonly WritingEntry[],
): { readonly id: WritingTheme; readonly title: string; readonly entries: WritingEntry[] }[] {
  return WRITING_THEMES.map((theme) => ({
    ...theme,
    entries: [...entries].sort(compare).filter((entry) => entry.theme === theme.id),
  })).filter((theme) => theme.entries.length > 0);
}
