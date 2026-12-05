/**
 * The content collections. Every schema lives in src/content/schemas.ts, where the guards and
 * local scripts import it too. Single YAML files hold one entry per key; folders hold one entry
 * per file, named by its id. Projects and internal articles (MDX) get their collections with
 * their first entry: an empty folder makes Astro warn on every build.
 */
import { defineCollection } from 'astro:content';
import { file, glob } from 'astro/loaders';
import {
  ExternalArticle,
  Fact,
  Library,
  Link,
  Person,
  Product,
  Role,
  Series,
} from './content/schemas.ts';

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
};
