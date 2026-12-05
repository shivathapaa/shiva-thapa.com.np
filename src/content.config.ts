/**
 * The content collections. Every schema lives in src/content/schemas.ts, where the guards and
 * local scripts import it too. Single YAML files hold one entry per key; folders hold one entry
 * per file, named by its id. Projects are MDX, one per file (`<id>.mdx`) or per folder
 * (`<id>/index.mdx`, beside its images); the folder they sit in (work, products, libraries,
 * archive) is for people, the `kind` is for the site. Nadira's pages beyond its main one
 * (/nadira/<id>) are MDX in nadira/. Internal articles get their collection with the first one:
 * an empty folder makes Astro warn on every build.
 */
import { defineCollection } from 'astro:content';
import { file, glob } from 'astro/loaders';
import {
  ExternalArticle,
  Fact,
  Library,
  Link,
  ModuleGraph,
  NadiraPage,
  Person,
  Product,
  Project,
  Role,
  Series,
} from './content/schemas.ts';
import { projectId } from './lib/projects.ts';

const folder = (name: string) => glob({ pattern: '*.yaml', base: `./src/content/${name}` });

export const collections = {
  person: defineCollection({ loader: file('src/content/person.yaml'), schema: Person }),
  links: defineCollection({ loader: file('src/content/links.yaml'), schema: Link }),
  facts: defineCollection({ loader: file('src/content/facts.yaml'), schema: Fact }),
  series: defineCollection({ loader: file('src/content/series.yaml'), schema: Series }),
  externalArticles: defineCollection({
    loader: file('src/content/external-articles.yaml'),
    schema: ExternalArticle,
  }),
  roles: defineCollection({ loader: folder('roles'), schema: Role }),
  products: defineCollection({ loader: folder('products'), schema: Product }),
  libraries: defineCollection({ loader: folder('libraries'), schema: Library }),
  moduleGraphs: defineCollection({
    loader: glob({ pattern: '*.json', base: './src/content/module-graphs' }),
    schema: ModuleGraph,
  }),
  projects: defineCollection({
    loader: glob({
      pattern: '**/*.mdx',
      base: './src/content/projects',
      generateId: ({ entry }) => projectId(entry),
    }),
    schema: Project,
  }),
  nadiraPages: defineCollection({
    loader: glob({ pattern: '*.mdx', base: './src/content/nadira' }),
    schema: NadiraPage,
  }),
};
