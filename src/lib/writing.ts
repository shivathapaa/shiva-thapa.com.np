/**
 * One list of everything written: articles published here and articles published elsewhere.
 * External entries link out and never get a page of their own; series parts are numbered on the
 * entries, so a series reads in order whatever the publication dates.
 */
import type { ExternalArticle, Series, WritingPlatform } from '../content/schemas.ts';

export const WRITING_PLATFORM_NAMES: Readonly<Record<WritingPlatform, string>> = {
  medium: 'Medium',
  devto: 'dev.to',
};

/** An article written here, as the index needs it. */
export interface InternalArticle {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly publishedAt: string;
  readonly series?: { readonly id: string; readonly part: number };
  readonly projects?: readonly string[];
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
