/**
 * Projects as the indexes and pages need them: ids, addresses, statuses and periods. Pure
 * functions over the Project schema, so the pages and the tests agree on every string.
 */
import type { Library, Product, Project } from '../content/schemas.ts';
import { bestStatus, productChannels } from './availability.ts';

/** `work/geokrishi-farm/index.mdx` and `archive/android-music-player.mdx` → the last name. */
export function projectId(entry: string): string {
  const id = entry
    .replace(/(?:\/index)?\.mdx$/, '')
    .split('/')
    .at(-1);
  if (!id) throw new Error(`no project id in ${entry}`);
  return id;
}

/**
 * Where a project's page lives, once it has one. Nadira has its own namespace, kept for its
 * architecture, changelog and docs; work on a shared page is a section of it, under its id;
 * archive entries never get a page.
 */
export function projectPath(id: string, project: Project): string | undefined {
  switch (project.kind) {
    case 'work':
      return project.sharedPage === undefined ? `/work/${id}` : `/work/${project.sharedPage}#${id}`;
    case 'product':
      return id === 'nadira' ? '/nadira' : `/products/${id}`;
    case 'library':
      return `/open-source/${id}`;
    case 'archive':
      return undefined;
  }
}

/** A collection entry: frontmatter plus the MDX body, which is empty for a plain index row. */
export interface ProjectEntry {
  readonly id: string;
  readonly data: Project;
  readonly body?: string | undefined;
}

/** An entry has a page once its body has words in it; until then it is a row without a link. */
export function hasPage(entry: ProjectEntry): boolean {
  return (
    !entry.data.draft &&
    projectPath(entry.id, entry.data) !== undefined &&
    (entry.body ?? '').trim() !== ''
  );
}

/** The address of an entry's page, or undefined while it has none. */
export function pageOf(entry: ProjectEntry): string | undefined {
  return hasPage(entry) ? projectPath(entry.id, entry.data) : undefined;
}

export const WORK_STATUS: Readonly<Record<Extract<Project, { kind: 'work' }>['status'], string>> = {
  live: 'live',
  'releasing-soon': 'releasing soon',
  pilot: 'pilot',
  unreleased: 'not yet released',
};

/** "2024 – now", "2021 – 2023", "2026": the years a project ran. */
export function period(project: Pick<Project, 'start' | 'end'>, ongoing = false): string {
  const start = project.start.slice(0, 4);
  const end = project.end?.slice(0, 4);
  if (end === undefined) return ongoing ? `${start} – now` : start;
  return end === start ? start : `${start} – ${end}`;
}

/** Entries in a fixed order of ids; every id must exist. */
export function inOrder<T extends { readonly id: string }>(
  entries: readonly T[],
  ids: readonly string[],
): T[] {
  return ids.map((id) => {
    const found = entries.find((entry) => entry.id === id);
    if (!found) throw new Error(`no project "${id}" in src/content/projects`);
    return found;
  });
}

/** Newest first, by start; then by title. */
export function byRecency<T extends { readonly data: Pick<Project, 'start' | 'title'> }>(
  entries: readonly T[],
): T[] {
  return [...entries].sort(
    (a, b) => b.data.start.localeCompare(a.data.start) || a.data.title.localeCompare(b.data.title),
  );
}

/** A product's state in an index row, in the same words as work: "live", not "available". */
const PRODUCT_STATUS: Readonly<Record<'live' | 'beta' | 'coming-soon', string>> = {
  live: 'live',
  beta: 'beta',
  'coming-soon': 'coming soon',
};

const ARCHIVE_STATUS: Readonly<Record<Extract<Project, { kind: 'archive' }>['status'], string>> = {
  finished: 'finished',
  abandoned: 'abandoned',
  superseded: 'superseded',
};

/** What an index row shows for a project. */
export interface ProjectRow {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  /** The page here; else a library's repository; else nothing, and the row is plain text. */
  readonly href?: string;
  readonly kind: string;
  readonly status: string;
}

export interface RowContext {
  readonly products: ReadonlyMap<string, Product>;
  readonly libraries: ReadonlyMap<string, Library>;
}

function required<T>(map: ReadonlyMap<string, T>, id: string, where: string): T {
  const found = map.get(id);
  if (found === undefined) throw new Error(`no ${where}/${id}.yaml`);
  return found;
}

/**
 * The row for an entry: work shows who it was for and its state; a product, whether it can be
 * had yet; a library, its latest version; the archive, its years.
 */
export function rowOf(entry: ProjectEntry, context: RowContext): ProjectRow {
  const project = entry.data;
  const page = pageOf(entry);
  const base = { id: entry.id, title: project.title, summary: project.summary };
  const link = (href: string | undefined) => (href === undefined ? {} : { href });
  switch (project.kind) {
    case 'work':
      return {
        ...base,
        ...link(page),
        kind: project.organization,
        status: WORK_STATUS[project.status],
      };
    case 'product': {
      const product = required(context.products, project.product, 'src/content/products');
      return {
        ...base,
        ...link(page),
        kind: 'product',
        status: PRODUCT_STATUS[bestStatus(productChannels(product))],
      };
    }
    case 'library': {
      const library = required(context.libraries, project.library, 'src/content/libraries');
      return {
        ...base,
        ...link(page ?? library.repository),
        kind: 'library',
        status: library.latest.version,
      };
    }
    case 'archive':
      return {
        ...base,
        ...link(project.repository),
        kind: period(project),
        status: ARCHIVE_STATUS[project.status],
      };
  }
}

/** What kind of page a project's is, for a tile's or page's kicker. */
export function kickerOf(project: Project): string {
  switch (project.kind) {
    case 'work':
      return `Professional work · ${project.organization}`;
    case 'product':
      return 'My product';
    case 'library':
      return 'Open source';
    case 'archive':
      return 'Early project';
  }
}

/** A project offered at the end of a page: where it is, and what it is. */
export interface NextProject {
  readonly href: string;
  readonly title: string;
  readonly summary: string;
  readonly kicker: string;
}

/**
 * The projects `ids` names, in that order, as "Where next" offers them. Each must have a page (or a
 * section of a shared page): an id without one fails the build, so an offer is never a dead link.
 */
export function nextProjects(
  ids: readonly string[],
  entries: readonly ProjectEntry[],
): NextProject[] {
  return ids.map((id) => {
    const entry = entries.find((candidate) => candidate.id === id);
    const href = entry && pageOf(entry);
    if (!entry || !href) throw new Error(`"next" names ${id}, which has no page`);
    return {
      href,
      title: entry.data.title,
      summary: entry.data.summary,
      kicker: kickerOf(entry.data),
    };
  });
}
