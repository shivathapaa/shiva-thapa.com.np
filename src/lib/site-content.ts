/**
 * The content the pages share, read from the collections. Pages only: it imports astro:content,
 * which exists inside Astro alone (the guards and scripts read the YAML with guards/lib/content.ts).
 */
import { getCollection, getEntry } from 'astro:content';
import type { Person } from '../content/schemas.ts';
import type { ProjectEntry, RowContext } from './projects.ts';
import { writingIndex, type WritingEntry } from './writing.ts';

export async function person(): Promise<Person> {
  const entry = await getEntry('person', 'shiva-thapa');
  if (!entry) throw new Error('no shiva-thapa in src/content/person.yaml');
  return entry.data;
}

/** Products and libraries by id, for index rows. */
export async function rowContext(): Promise<RowContext> {
  const [products, libraries] = await Promise.all([
    getCollection('products'),
    getCollection('libraries'),
  ]);
  return {
    products: new Map(products.map(({ id, data }) => [id, data])),
    libraries: new Map(libraries.map(({ id, data }) => [id, data])),
  };
}

/** Every project that is not a draft, of one kind or all. */
export async function projects(kind?: ProjectEntry['data']['kind']): Promise<ProjectEntry[]> {
  return getCollection(
    'projects',
    ({ data }) => !data.draft && (kind === undefined || data.kind === kind),
  );
}

/** Everything written, newest first. Articles written here join when the first one lands. */
export async function writing(): Promise<WritingEntry[]> {
  const [external, series] = await Promise.all([
    getCollection('externalArticles'),
    getCollection('series'),
  ]);
  return writingIndex(
    [],
    external.map(({ id, data }) => [id, data] as const),
    new Map(series.map(({ id, data }) => [id, data])),
  );
}
