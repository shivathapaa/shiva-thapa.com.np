// Reads the site's YAML content outside Astro, for the guards and the local scripts. The YAML
// options are Astro's own (@astrojs/internal-helpers/yaml), so a date parses the same way here,
// and every entry is validated with the schemas content.config.ts registers.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseDocument } from 'yaml';
import type { z } from 'astro/zod';
import {
  ExternalArticle,
  Fact,
  Id,
  Library,
  Link,
  Person,
  Product,
  Project,
  Role,
  Series,
} from '../../src/content/schemas.ts';
import { projectId } from '../../src/lib/projects.ts';

/** Parses YAML the way Astro's file and glob loaders do. Throws on a syntax error. */
export function parseYaml(source: string): unknown {
  const document = parseDocument(source, {
    customTags: ['timestamp'],
    merge: true,
    schema: 'core',
  });
  const [error] = document.errors;
  if (error) throw error;
  return document.toJS();
}

/** A content file that failed to parse or validate, with a project-relative path. */
export interface ContentProblem {
  readonly file: string;
  readonly message: string;
}

export class ContentError extends Error {
  readonly problems: readonly ContentProblem[];

  constructor(problems: readonly ContentProblem[]) {
    super(problems.map((problem) => `${problem.file}: ${problem.message}`).join('\n'));
    this.problems = problems;
  }
}

export interface SiteContent {
  readonly person: ReadonlyMap<string, Person>;
  readonly links: ReadonlyMap<string, Link>;
  readonly facts: ReadonlyMap<string, Fact>;
  readonly series: ReadonlyMap<string, Series>;
  readonly externalArticles: ReadonlyMap<string, ExternalArticle>;
  readonly roles: ReadonlyMap<string, Role>;
  readonly products: ReadonlyMap<string, Product>;
  readonly libraries: ReadonlyMap<string, Library>;
  /** Project frontmatter from src/content/projects/ (MDX), by id. */
  readonly projects: ReadonlyMap<string, Project>;
}

/** The YAML frontmatter of an MDX file, parsed; undefined when the file has none. */
export function frontmatter(source: string): unknown {
  const block = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(source)?.[1];
  return block === undefined ? undefined : parseYaml(block);
}

/** Formats a Zod error as one line per issue: `facts.foo.source.url: expected an https:// URL`. */
function describe(error: z.ZodError, prefix: string): string {
  return error.issues
    .map(
      (issue) =>
        `${[prefix, ...issue.path].filter((part) => part !== '').join('.')}: ${issue.message}`,
    )
    .join('; ');
}

/**
 * Loads and validates every YAML collection under `root/src/content`. Throws a ContentError
 * listing every problem, so one run reports them all.
 */
export function loadContent(root: string): SiteContent {
  const problems: ContentProblem[] = [];
  const contentDir = path.join(root, 'src', 'content');

  function read(relative: string): unknown {
    const file = path.posix.join('src/content', relative);
    try {
      return parseYaml(readFileSync(path.join(contentDir, relative), 'utf8'));
    } catch (error) {
      problems.push({ file, message: (error as Error).message.split('\n')[0] ?? 'unreadable' });
      return undefined;
    }
  }

  function keyed<T extends z.ZodType>(relative: string, schema: T): Map<string, z.infer<T>> {
    const entries = new Map<string, z.infer<T>>();
    const data = read(relative);
    if (data === undefined) return entries;
    if (typeof data !== 'object' || data === null || Array.isArray(data)) {
      problems.push({ file: `src/content/${relative}`, message: 'expected entries keyed by id' });
      return entries;
    }
    for (const [id, raw] of Object.entries(data)) {
      if (!Id.safeParse(id).success) {
        problems.push({
          file: `src/content/${relative}`,
          message: `${id}: expected a kebab-case id`,
        });
        continue;
      }
      const result = schema.safeParse(raw);
      if (result.success) entries.set(id, result.data);
      else problems.push({ file: `src/content/${relative}`, message: describe(result.error, id) });
    }
    return entries;
  }

  function folder<T extends z.ZodType>(name: string, schema: T): Map<string, z.infer<T>> {
    const entries = new Map<string, z.infer<T>>();
    const directory = path.join(contentDir, name);
    if (!existsSync(directory)) return entries;
    for (const fileName of readdirSync(directory)
      .filter((entry) => entry.endsWith('.yaml'))
      .sort()) {
      const data = read(`${name}/${fileName}`);
      if (data === undefined) continue;
      const result = schema.safeParse(data);
      const id = fileName.replace(/\.yaml$/, '');
      if (result.success) entries.set(id, result.data);
      else
        problems.push({
          file: `src/content/${name}/${fileName}`,
          message: describe(result.error, ''),
        });
    }
    return entries;
  }

  function mdxProjects(): Map<string, Project> {
    const entries = new Map<string, Project>();
    const directory = path.join(contentDir, 'projects');
    if (!existsSync(directory)) return entries;
    const files = readdirSync(directory, { recursive: true })
      .map((name) => String(name).split(path.sep).join('/'))
      .filter((name) => name.endsWith('.mdx'))
      .sort();
    for (const relative of files) {
      const file = `src/content/projects/${relative}`;
      let data: unknown;
      try {
        data = frontmatter(readFileSync(path.join(directory, relative), 'utf8'));
      } catch (error) {
        problems.push({ file, message: (error as Error).message.split('\n')[0] ?? 'unreadable' });
        continue;
      }
      const id = projectId(relative);
      const result = Project.safeParse(data ?? {});
      if (!result.success) problems.push({ file, message: describe(result.error, '') });
      else if (entries.has(id)) problems.push({ file, message: `a second project named "${id}"` });
      else entries.set(id, result.data);
    }
    return entries;
  }

  const content: SiteContent = {
    person: keyed('person.yaml', Person),
    links: keyed('links.yaml', Link),
    facts: keyed('facts.yaml', Fact),
    series: keyed('series.yaml', Series),
    externalArticles: keyed('external-articles.yaml', ExternalArticle),
    roles: folder('roles', Role),
    products: folder('products', Product),
    libraries: folder('libraries', Library),
    projects: mdxProjects(),
  };
  checkSeries(content, problems);
  checkArticleProjects(content, problems);
  checkFeatured(content, problems);
  checkProjectNext(content, problems);
  if (problems.length > 0) throw new ContentError(problems);
  return content;
}

/** No two featured articles share a place. */
export function checkFeatured(content: SiteContent, problems: ContentProblem[]): void {
  const places = new Map<number, string>();
  for (const [id, article] of content.externalArticles) {
    if (article.featured === undefined) continue;
    const taken = places.get(article.featured);
    if (taken) {
      problems.push({
        file: 'src/content/external-articles.yaml',
        message: `${id}.featured: place ${article.featured} is taken by ${taken}`,
      });
    }
    places.set(article.featured, id);
  }
}

/** Every page a project's "Where next" offers exists, and is not the project itself. */
export function checkProjectNext(content: SiteContent, problems: ContentProblem[]): void {
  for (const [id, project] of content.projects) {
    for (const next of project.next) {
      if (next === id || !content.projects.has(next)) {
        problems.push({
          file: `src/content/projects/ (${id})`,
          message: `${id}.next: ${next === id ? 'a project cannot offer itself' : `no project "${next}"`}`,
        });
      }
    }
  }
}

/** Every series an article names exists, and no two articles claim the same part. */
function checkSeries(content: SiteContent, problems: ContentProblem[]): void {
  const parts = new Set<string>();
  for (const [id, article] of content.externalArticles) {
    if (!article.series) continue;
    const file = 'src/content/external-articles.yaml';
    if (!content.series.has(article.series.id)) {
      problems.push({ file, message: `${id}.series.id: no series "${article.series.id}"` });
    }
    const part = `${article.series.id} ${article.series.part}`;
    if (parts.has(part)) problems.push({ file, message: `${id}.series: part ${part} is taken` });
    parts.add(part);
  }
}

/** Every project an article names exists. */
function checkArticleProjects(content: SiteContent, problems: ContentProblem[]): void {
  for (const [id, article] of content.externalArticles) {
    for (const project of article.projects) {
      if (!content.projects.has(project)) {
        problems.push({
          file: 'src/content/external-articles.yaml',
          message: `${id}.projects: no project "${project}" in src/content/projects/`,
        });
      }
    }
  }
}
