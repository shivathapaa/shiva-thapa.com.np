import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  checkFeatured,
  checkProjectNext,
  ContentError,
  frontmatter,
  loadContent,
  parseYaml,
  type ContentProblem,
  type SiteContent,
} from '../../guards/lib/content.ts';
import {
  Availability,
  ExternalArticle,
  Fact,
  Library,
  NadiraPage,
  PlainDate,
  PlainYearOrMonth,
  Product,
  Project,
  Role,
  Series,
  Source,
} from '../../src/content/schemas.ts';

const root = path.resolve(import.meta.dirname, '../..');

const verified = {
  status: 'verified',
  label: 'Commits',
  value: 3138,
  unit: 'count',
  display: 'floor',
  asOf: '2026-12-03',
  maxAgeDays: 30,
  source: {
    type: 'private-repo',
    label: 'Nadira repository (private)',
    method: 'git rev-list --count --no-merges main',
  },
};

/** The messages of a failed parse, or [] when it passes. */
const issues = (result: { success: boolean; error?: { issues: { message: string }[] } }) =>
  result.success ? [] : (result.error?.issues.map((issue) => issue.message) ?? []);

describe('the site content', () => {
  it('loads and validates, exactly as committed', () => {
    const content = loadContent(root);
    expect(content.facts.size).toBeGreaterThan(0);
    expect(content.person.has('shiva-thapa')).toBe(true);
    expect(content.projects.get('geokrishi-farm')?.kind).toBe('work');
    expect(content.projects.get('android-music-player')?.kind).toBe('archive');
  });

  it('reads the frontmatter of an MDX file, and only that', () => {
    expect(frontmatter('---\nkind: work\nstart: 2024-07\n---\n\nThe body.\n')).toEqual({
      kind: 'work',
      start: '2024-07',
    });
    expect(frontmatter('No frontmatter.')).toBeUndefined();
  });

  it('reads unquoted dates the way Astro does, and normalises them', () => {
    const data = parseYaml('day: 2026-12-04\nmonth: 2024-05') as { day: unknown; month: unknown };
    expect(data.day).toBeInstanceOf(Date);
    expect(data.month).toBe('2024-05');
    expect(PlainDate.parse(data.day)).toBe('2026-12-04');
    expect(PlainDate.parse('2026-12-04')).toBe('2026-12-04');
  });

  it('reports every problem in a broken content folder at once', () => {
    expect(() => loadContent(path.join(root, 'tests/fixtures/broken-content'))).toThrow(
      ContentError,
    );
    try {
      loadContent(path.join(root, 'tests/fixtures/broken-content'));
    } catch (error) {
      const files = (error as ContentError).problems.map((problem) => problem.file);
      expect(files).toEqual(
        expect.arrayContaining(['src/content/facts.yaml', 'src/content/links.yaml']),
      );
    }
  });
});

describe('Fact', () => {
  it('accepts a verified fact with a source and an as-of date', () => {
    expect(issues(Fact.safeParse(verified))).toEqual([]);
  });

  it('gives a pending fact no value to render', () => {
    expect(
      issues(
        Fact.safeParse({ status: 'pending-evidence', label: 'Claim', note: 'Needs a source.' }),
      ),
    ).toEqual([]);
    expect(
      Fact.safeParse({ status: 'pending-evidence', label: 'Claim', note: 'x', value: 1 }).success,
    ).toBe(false);
  });

  it('refuses a verified fact without a source or date', () => {
    const { source: _source, ...unsourced } = verified;
    expect(Fact.safeParse(unsourced).success).toBe(false);
    expect(Fact.safeParse({ ...verified, asOf: '3 Dec 2026' }).success).toBe(false);
  });

  it('rounds counts only, keeps percentages within 100 and counts whole', () => {
    expect(issues(Fact.safeParse({ ...verified, unit: 'percent', value: 93 }))).toContain(
      'display "floor" rounds counts only; use "exact"',
    );
    expect(
      issues(Fact.safeParse({ ...verified, unit: 'percent', display: 'exact', value: 101 })),
    ).toContain('a percentage cannot exceed 100');
    expect(issues(Fact.safeParse({ ...verified, value: 3.5 }))).toContain(
      'a count is a whole number',
    );
  });
});

describe('Source', () => {
  it.each([
    'git -C /Users/someone/Developer/Nadira log',
    'see https://gitlab.example.com/group/repo',
    'ask someone@example.com',
    'the build server ci.internal',
    'counted in ~/Developer/Nadira/',
  ])('keeps a private repository unlocated: rejects %s', (method) => {
    const result = Source.safeParse({
      type: 'private-repo',
      label: 'Nadira repository (private)',
      method,
    });
    expect(issues(result)).toContain(
      'private-repo text must not hold a URL, email address, path or host name',
    );
  });

  it('has no field for a private repository path or host', () => {
    expect(
      Source.safeParse({
        type: 'private-repo',
        label: 'Nadira (private)',
        method: 'git log',
        path: 'x',
      }).success,
    ).toBe(false);
  });

  it('ties a store source to its store', () => {
    expect(
      Source.safeParse({
        type: 'store',
        store: 'google-play',
        url: 'https://apps.apple.com/app/id1',
      }).success,
    ).toBe(false);
    expect(Source.safeParse({ type: 'url', url: 'http://example.org' }).success).toBe(false);
  });
});

describe('Availability and Product', () => {
  it('gives an unreleased channel no URL', () => {
    expect(
      Availability.safeParse({
        platform: 'ios',
        store: 'app-store',
        status: 'coming-soon',
        url: 'https://apps.apple.com/app/id1',
      }).success,
    ).toBe(false);
  });

  it('requires a live channel to link to its own store', () => {
    expect(
      issues(
        Availability.safeParse({
          platform: 'android',
          store: 'google-play',
          status: 'live',
          url: 'https://example.org/app',
        }),
      ),
    ).toContain('a google-play link must be on play.google.com');
  });

  it('refuses a platform its store does not serve', () => {
    expect(
      issues(
        Availability.safeParse({ platform: 'ios', store: 'google-play', status: 'coming-soon' }),
      ),
    ).toContain('ios is not distributed through google-play');
  });

  it('needs availability or apps, and no channel twice', () => {
    expect(Product.safeParse({ name: 'Empty' }).success).toBe(false);
    const twice = { platform: 'android', store: 'google-play', status: 'coming-soon' };
    expect(issues(Product.safeParse({ name: 'X', availability: [twice, twice] }))).toContain(
      'a channel is listed twice',
    );
  });
});

describe('Library, Role and ExternalArticle', () => {
  it('accepts each install channel with its own identifier', () => {
    const library = {
      name: 'L',
      repository: 'https://github.com/a/l',
      license: 'MIT',
      latest: { version: '1.0.0', releasedOn: '2026-01-01', verifiedOn: '2026-12-04' },
      channels: [
        { type: 'maven-central', coordinates: 'io.github.a:l' },
        { type: 'npm', package: '@a/l' },
        { type: 'pypi', project: 'l-py' },
      ],
    };
    expect(issues(Library.safeParse(library))).toEqual([]);
    expect(
      Library.safeParse({ ...library, channels: [{ type: 'npm', pkg: '@a/l' }] }).success,
    ).toBe(false);
    expect(
      Library.safeParse({ ...library, latest: { ...library.latest, version: 'v1' } }).success,
    ).toBe(false);
  });

  it('ends a role after it starts', () => {
    const role = { organization: { name: 'O' }, title: 'T', start: '2024-05', end: '2023-01' };
    expect(issues(Role.safeParse(role))).toContain('a role ends after it starts');
  });

  it('keeps each copy of an article on its own platform', () => {
    const article = {
      title: 'T',
      publishedAt: '2026-01-01',
      platform: 'medium',
      url: 'https://dev.to/a/t',
      theme: 'architecture',
    };
    expect(issues(ExternalArticle.safeParse(article))).toContain(
      'a medium URL must be on medium.com',
    );
    expect(
      issues(
        ExternalArticle.safeParse({
          ...article,
          url: 'https://medium.com/@a/t',
          alsoOn: [{ platform: 'medium', url: 'https://medium.com/@a/t2' }],
        }),
      ),
    ).toContain('alsoOn lists other platforms only');
  });
});

describe('ExternalArticle, Series: what /writing shows', () => {
  const article = {
    title: 'T',
    publishedAt: '2026-01-01',
    platform: 'medium',
    url: 'https://medium.com/@a/t',
    theme: 'architecture',
  };

  it('files every article under exactly one known theme', () => {
    expect(ExternalArticle.safeParse(article).success).toBe(true);
    const { theme: _, ...themeless } = article;
    expect(ExternalArticle.safeParse(themeless).success).toBe(false);
    expect(ExternalArticle.safeParse({ ...article, theme: 'gossip' }).success).toBe(false);
  });

  it('keeps numbers out of my summaries, which sit beside quoted titles', () => {
    expect(
      ExternalArticle.safeParse({ ...article, summary: 'How one repository ships apps.' }).success,
    ).toBe(true);
    for (const summary of [
      'How 6 apps share code.',
      'How six apps share code.',
      'Thousands of lines.',
    ]) {
      expect(issues(ExternalArticle.safeParse({ ...article, summary }))).toContain(
        'no numbers here: a number needs a fact and <Metric>',
      );
    }
    expect(Series.safeParse({ title: 'S', description: 'Part three of it.' }).success).toBe(false);
    expect(Series.safeParse({ title: 'S', description: 'What it covers.' }).success).toBe(true);
  });

  it('ranks featured articles with whole places, 1 first', () => {
    expect(ExternalArticle.safeParse({ ...article, featured: 1 }).success).toBe(true);
    expect(ExternalArticle.safeParse({ ...article, featured: 0 }).success).toBe(false);
    expect(ExternalArticle.safeParse({ ...article, featured: 1.5 }).success).toBe(false);
  });
});

describe('content cross-checks', () => {
  const empty = new Map();
  const content = (parts: Partial<SiteContent>): SiteContent => ({
    person: empty,
    links: empty,
    facts: empty,
    series: empty,
    externalArticles: empty,
    roles: empty,
    products: empty,
    libraries: empty,
    projects: empty,
    ...parts,
  });
  const archive = (next: string[]) =>
    Project.parse({
      kind: 'archive',
      title: 'T',
      summary: 'S',
      start: 2021,
      status: 'finished',
      next,
    });

  it('offers only pages that exist, and never the page itself', () => {
    const problems: ContentProblem[] = [];
    const projects = new Map([
      ['a', archive(['b'])],
      ['b', archive(['b', 'gone'])],
    ]);
    checkProjectNext(content({ projects }), problems);
    expect(problems.map((problem) => problem.message)).toEqual([
      'b.next: a project cannot offer itself',
      'b.next: no project "gone"',
    ]);
  });

  it('gives each featured article its own place', () => {
    const problems: ContentProblem[] = [];
    const base = {
      title: 'T',
      publishedAt: '2026-01-01',
      platform: 'medium',
      theme: 'architecture',
    };
    const externalArticles = new Map([
      ['a', ExternalArticle.parse({ ...base, url: 'https://medium.com/@a/a', featured: 1 })],
      ['b', ExternalArticle.parse({ ...base, url: 'https://medium.com/@a/b', featured: 1 })],
    ]);
    checkFeatured(content({ externalArticles }), problems);
    expect(problems.map((problem) => problem.message)).toEqual([
      'b.featured: place 1 is taken by a',
    ]);
  });
});

describe('Project', () => {
  const work = {
    kind: 'work',
    title: 'T',
    summary: 'S',
    organization: 'Pathway',
    role: 'R',
    claim: 'verified',
    status: 'live',
    start: '2024-07',
  };

  it('takes a year or a month, as YAML reads them', () => {
    expect(PlainYearOrMonth.parse(2021)).toBe('2021');
    expect(PlainYearOrMonth.parse('2024-05')).toBe('2024-05');
    expect(PlainYearOrMonth.safeParse('2024-13').success).toBe(false);
    expect(PlainYearOrMonth.safeParse('May 2024').success).toBe(false);
  });

  it('ends after it starts, compared at the coarser precision', () => {
    expect(Project.safeParse({ ...work, start: '2021-11', end: 2021 }).success).toBe(true);
    expect(issues(Project.safeParse({ ...work, start: '2022-01', end: 2021 }))).toContain(
      'a project ends after it starts',
    );
  });

  it('gives each kind its own fields', () => {
    expect(
      issues(Project.safeParse({ ...work, repository: 'https://github.com/a/b' })),
    ).not.toEqual([]);
    expect(Project.parse(work)).toMatchObject({ fieldTechnology: false });
    expect(Project.parse({ ...work, fieldTechnology: true })).toMatchObject({
      fieldTechnology: true,
    });
    expect(Project.safeParse({ ...work, fieldTechnology: 'yes' }).success).toBe(false);
    expect(Project.safeParse({ ...work, sharedPage: 'field-apps' }).success).toBe(true);
    expect(Project.safeParse({ ...work, sharedPage: 'elsewhere' }).success).toBe(false);
    const archive = {
      kind: 'archive',
      title: 'T',
      summary: 'S',
      start: 2021,
      status: 'superseded',
      repository: 'https://github.com/a/b',
    };
    expect(Project.safeParse(archive).success).toBe(true);
    expect(Project.safeParse({ ...archive, repository: 'http://github.com/a/b' }).success).toBe(
      false,
    );
    expect(Project.safeParse({ ...archive, fieldTechnology: true }).success).toBe(false);
  });

  it('takes an opening line, a meta description of search length, a cover key and next pages', () => {
    const page = {
      ...work,
      outcome: 'I led the rebuild.',
      description: 'A description long enough for a search result, and short enough to fit in one.',
      cover: 'geokrishi-split',
      next: ['field-apps-entry'],
    };
    expect(Project.parse(page)).toMatchObject({
      cover: 'geokrishi-split',
      next: ['field-apps-entry'],
    });
    expect(Project.parse(work)).toMatchObject({ next: [] });
    expect(Project.safeParse({ ...page, description: 'Too short.' }).success).toBe(false);
    expect(Project.safeParse({ ...page, description: 'x'.repeat(161) }).success).toBe(false);
    expect(Project.safeParse({ ...page, cover: 'Not A Key' }).success).toBe(false);
  });
});

describe('NadiraPage', () => {
  it('has a title and a one-line summary, nothing else', () => {
    const page = { title: 'How Nadira is built', summary: 'One codebase.' };
    expect(NadiraPage.safeParse(page).success).toBe(true);
    expect(NadiraPage.safeParse({ ...page, summary: 'Two\nlines.' }).success).toBe(false);
    expect(NadiraPage.safeParse({ ...page, draft: true }).success).toBe(false);
  });
});
