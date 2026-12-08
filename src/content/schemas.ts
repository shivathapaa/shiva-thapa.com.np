/**
 * The content schemas. src/content.config.ts registers the collections with them, and the guards
 * and local scripts, which Node runs directly, validate the same YAML with them. So this module
 * imports only `astro/zod` (Zod 4), never `astro:content`, which exists only inside Astro.
 *
 * Objects are strict: an unknown key is an error, so a typo cannot pass silently and a private
 * repository source cannot grow a path or a host.
 */
import { z } from 'astro/zod';

/** A kebab-case id: lowercase letters and digits joined by single hyphens. */
export const Id = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'expected a kebab-case id');

/**
 * A calendar date, `2026-12-04`. Astro's YAML parser reads an unquoted date as a Date at UTC
 * midnight and a plain parser reads it as a string; both become the same string, which carries no
 * time zone.
 */
export const PlainDate = z
  .union([z.date(), z.iso.date()])
  .transform((value) => (typeof value === 'string' ? value : value.toISOString().slice(0, 10)));

/** A calendar month, `2024-05`. YAML reads it as a string either way. */
export const PlainMonth = z
  .string()
  .regex(/^\d{4}-(?:0[1-9]|1[0-2])$/, 'expected a month as YYYY-MM');

/**
 * A year (`2021`) or a month (`2024-05`), for periods known only to the year. YAML reads a bare
 * year as a number; both become a string.
 */
export const PlainYearOrMonth = z
  .union([
    z.int().min(1990).max(2100),
    z.string().regex(/^\d{4}(?:-(?:0[1-9]|1[0-2]))?$/, 'expected a year or a month as YYYY-MM'),
  ])
  .transform(String);

export const HttpsUrl = z.url({ protocol: /^https$/, error: 'expected an https:// URL' });

/** A release version: 0.7.0, 3.3.0, 2.0.0-beta01. */
export const Version = z.string().regex(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?$/, 'expected x.y.z');

/** One line of text: no line breaks, no leading or trailing space. */
const Line = z
  .string()
  .min(1)
  .regex(/^\S(?:[^\n]*\S)?$/, 'expected one line without surrounding space');

// ---------------------------------------------------------------------------------------------
// Sources and facts

export const Registry = z.enum(['maven-central', 'gradle-plugin-portal', 'npm', 'pypi', 'pub-dev']);

export const Store = z.enum([
  'google-play',
  'app-store',
  'mac-app-store',
  'galaxy-store',
  'direct',
]);
export type Store = z.infer<typeof Store>;

/** The hosts a store's listings live on. `direct` downloads may be served from anywhere. */
export const STORE_HOSTS: Readonly<Record<Store, readonly string[]>> = {
  'google-play': ['play.google.com'],
  'app-store': ['apps.apple.com'],
  'mac-app-store': ['apps.apple.com'],
  'galaxy-store': ['galaxy.store', 'galaxystore.samsung.com'],
  direct: [],
};

/** True when `url` is on one of the store's hosts (always true for `direct`). */
export function isStoreUrl(store: Store, url: string): boolean {
  const hosts = STORE_HOSTS[store];
  return hosts.length === 0 || hosts.includes(new URL(url).hostname);
}

/**
 * Text that describes private material without locating it: no URL, email address, file path or
 * host name. A private repository is named ("Nadira repository (private)") and the command that
 * measured it is given ("git rev-list --count --no-merges main"); nothing more.
 */
const PrivateText = Line.refine(
  (text) =>
    !/:\/\//.test(text) &&
    !/[\w.+-]+@[\w-]+\.[\w.-]+/.test(text) &&
    !/(?:^|[\s("'`])(?:~|\.{1,2})?\/[\w.-]+\//.test(text) &&
    !/[A-Za-z]:\\/.test(text) &&
    !/\b[\w-]+(?:\.[\w-]+)*\.(?:com|net|org|np|io|dev|app|cloud|co|local|internal|corp|lan|home)\b/i.test(
      text,
    ),
  'private-repo text must not hold a URL, email address, path or host name',
);

/** Where a fact comes from. A stranger can follow every source except a private repository. */
export const Source = z
  .discriminatedUnion('type', [
    z.strictObject({ type: z.literal('url'), url: HttpsUrl, title: Line.optional() }),
    z.strictObject({ type: z.literal('registry'), registry: Registry, url: HttpsUrl }),
    z.strictObject({ type: z.literal('store'), store: Store, url: HttpsUrl }),
    z.strictObject({ type: z.literal('public-repo'), url: HttpsUrl, method: Line }),
    z.strictObject({ type: z.literal('private-repo'), label: PrivateText, method: PrivateText }),
  ])
  .refine((source) => source.type !== 'store' || isStoreUrl(source.store, source.url), {
    message: 'a store source must link to that store',
    path: ['url'],
  });
export type Source = z.infer<typeof Source>;

export const FactUnit = z.enum(['count', 'percent', 'ms', 'megabytes']);
export type FactUnit = z.infer<typeof FactUnit>;

/**
 * How a value is written. `exact`: 3,138. `floor`: two significant figures, rounded down, and a
 * plus (3,100+), so a growing count stays true after its as-of date. `compact`: the same rounding
 * in compact notation (100K+), the way store badges show downloads.
 */
export const FactDisplay = z.enum(['exact', 'floor', 'compact']);
export type FactDisplay = z.infer<typeof FactDisplay>;

export const VerifiedFact = z.strictObject({
  status: z.literal('verified'),
  /** What is counted, in a few words: "Commits to Nadira". */
  label: Line,
  value: z.number().nonnegative(),
  unit: FactUnit,
  display: FactDisplay,
  /** The day the value was read from its source. */
  asOf: PlainDate,
  /** How long the value may stand before it is checked again (freshness). */
  maxAgeDays: z.int().positive(),
  source: Source,
});
export type VerifiedFact = z.infer<typeof VerifiedFact>;

/** A claim without evidence yet. It has no value, so nothing can render it. */
export const PendingFact = z.strictObject({
  status: z.literal('pending-evidence'),
  label: Line,
  /** What evidence would verify it. */
  note: Line,
});
export type PendingFact = z.infer<typeof PendingFact>;

export const Fact = z
  .discriminatedUnion('status', [VerifiedFact, PendingFact])
  .superRefine((fact, context) => {
    if (fact.status !== 'verified') return;
    if (fact.unit === 'percent' && fact.value > 100) {
      context.addIssue({
        code: 'custom',
        message: 'a percentage cannot exceed 100',
        path: ['value'],
      });
    }
    if (fact.display !== 'exact' && fact.unit !== 'count') {
      context.addIssue({
        code: 'custom',
        message: `display "${fact.display}" rounds counts only; use "exact"`,
        path: ['display'],
      });
    }
    if (fact.unit === 'count' && !Number.isInteger(fact.value)) {
      context.addIssue({ code: 'custom', message: 'a count is a whole number', path: ['value'] });
    }
  });
export type Fact = z.infer<typeof Fact>;

// ---------------------------------------------------------------------------------------------
// Products and availability

export const Platform = z.enum([
  'android',
  'wear-os',
  'android-auto',
  'ios',
  'ipados',
  'macos',
  'windows',
  'linux',
]);
export type Platform = z.infer<typeof Platform>;

/** Where each platform can be distributed. */
export const PLATFORM_STORES: Readonly<Record<Platform, readonly Store[]>> = {
  android: ['google-play', 'galaxy-store', 'direct'],
  'wear-os': ['google-play', 'galaxy-store'],
  'android-auto': ['google-play'],
  ios: ['app-store'],
  ipados: ['app-store'],
  macos: ['mac-app-store', 'direct'],
  windows: ['direct'],
  linux: ['direct'],
};

const Channel = { platform: Platform, store: Store };

/**
 * One distribution channel of a product and its state. Only `live` and `beta` carry a URL, so a
 * store link cannot exist for anything unreleased; launch day flips `coming-soon` to `live`.
 */
export const Availability = z
  .discriminatedUnion('status', [
    z.strictObject({
      status: z.literal('live'),
      ...Channel,
      url: HttpsUrl,
      since: PlainDate.optional(),
    }),
    z.strictObject({ status: z.literal('beta'), ...Channel, program: Line, url: HttpsUrl }),
    z.strictObject({ status: z.literal('coming-soon'), ...Channel, eta: Line.optional() }),
  ])
  .superRefine((channel, context) => {
    if (!PLATFORM_STORES[channel.platform].includes(channel.store)) {
      context.addIssue({
        code: 'custom',
        message: `${channel.platform} is not distributed through ${channel.store}`,
        path: ['store'],
      });
    }
    if (channel.status !== 'coming-soon' && !isStoreUrl(channel.store, channel.url)) {
      context.addIssue({
        code: 'custom',
        message: `a ${channel.store} link must be on ${STORE_HOSTS[channel.store].join(' or ')}`,
        path: ['url'],
      });
    }
  });
export type Availability = z.infer<typeof Availability>;

/** No platform appears twice through the same store. */
const distinctChannels = (channels: readonly Availability[]) =>
  new Set(channels.map((channel) => `${channel.platform} ${channel.store}`)).size ===
  channels.length;

export const App = z.strictObject({
  id: Id,
  name: Line,
  availability: z.array(Availability).min(1).refine(distinctChannels, 'a channel is listed twice'),
});
export type App = z.infer<typeof App>;

/** An independent product: one app (Nadira) or a family of apps (Tallyo). */
export const Product = z
  .strictObject({
    name: Line,
    /** The product's own palette on this site (`data-room`). */
    room: z.enum(['nadira', 'tallyo']).optional(),
    /** The product's own site: privacy, terms and support. */
    site: HttpsUrl.optional(),
    availability: z
      .array(Availability)
      .default([])
      .refine(distinctChannels, 'a channel is listed twice'),
    apps: z.array(App).default([]),
  })
  .refine((product) => product.availability.length > 0 || product.apps.length > 0, {
    message: 'a product lists its own availability or its apps',
  })
  .refine((product) => new Set(product.apps.map((app) => app.id)).size === product.apps.length, {
    message: 'app ids must be unique',
    path: ['apps'],
  });
export type Product = z.infer<typeof Product>;

// ---------------------------------------------------------------------------------------------
// Libraries

/** Shown above the install line when a channel has more than one artifact. */
const Note = Line.optional();

/** One way to install a library. Each kind names the identifier its tool expects. */
export const LibraryChannel = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('maven-central'),
    coordinates: z.string().regex(/^[\w.-]+:[\w.-]+$/, 'expected group:artifact'),
    /** `api` where the consumer's own framework re-exports the artifact. */
    configuration: z.enum(['implementation', 'api']).default('implementation'),
    note: Note,
  }),
  z.strictObject({
    type: z.literal('gradle-plugin-portal'),
    pluginId: z.string().regex(/^[a-z][\w-]*(?:\.[a-z][\w-]*)+$/i, 'expected a plugin id'),
    note: Note,
  }),
  z.strictObject({
    type: z.literal('npm'),
    package: z.string().regex(/^(?:@[\w.-]+\/)?[\w.-]+$/),
    note: Note,
  }),
  z.strictObject({ type: z.literal('spm'), repository: HttpsUrl, product: Line, note: Note }),
  z.strictObject({ type: z.literal('pypi'), project: z.string().regex(/^[\w.-]+$/), note: Note }),
  z.strictObject({
    type: z.literal('pub-dev'),
    package: z.string().regex(/^[a-z0-9_]+$/),
    note: Note,
  }),
]);
export type LibraryChannel = z.infer<typeof LibraryChannel>;

export const Library = z.strictObject({
  name: Line,
  repository: HttpsUrl,
  docs: HttpsUrl.optional(),
  license: z.enum(['Apache-2.0', 'MPL-2.0', 'MIT']),
  /** What the latest version needs, from its README: "Gradle 9.0+". */
  requires: z.array(Line).default([]),
  latest: z.strictObject({
    version: Version,
    releasedOn: PlainDate,
    /** The day the version was read from the registries. */
    verifiedOn: PlainDate,
  }),
  channels: z.array(LibraryChannel).min(1),
});
export type Library = z.infer<typeof Library>;

// ---------------------------------------------------------------------------------------------
// People, links and roles

export const Person = z.strictObject({
  name: Line,
  /** The name in Devanagari, as on the name plate. */
  alternateName: Line,
  jobTitle: Line,
  locality: Line,
  country: Line,
  timeZone: Line,
  email: z.email(),
  /** What kind of work is wanted (Person JSON-LD `seeks`). */
  seeks: Line,
  knowsAbout: z.array(Line).min(1),
  /** What I use, by how much: daily in production, in shipped work, or still exploring. */
  skills: z.strictObject({
    core: z.array(Line).min(1),
    working: z.array(Line).default([]),
    exploring: z.array(Line).default([]),
  }),
  /** Degrees, as on the CV. */
  education: z
    .array(
      z.strictObject({
        qualification: Line,
        institution: Line,
        location: Line.optional(),
        start: PlainYearOrMonth,
        end: PlainYearOrMonth.optional(),
      }),
    )
    .default([]),
});
export type Person = z.infer<typeof Person>;

/**
 * A public page of mine elsewhere: a profile, a registry account, the store developer page.
 * Every one is my own, so a link to it may carry rel="me" (and only these may).
 * `footer` lists it in the site footer, at that position.
 */
export const Link = z.strictObject({
  label: Line,
  url: HttpsUrl,
  kind: z.enum(['profile', 'registry', 'store']),
  footer: z.int().positive().optional(),
});
export type Link = z.infer<typeof Link>;

export const Role = z
  .strictObject({
    organization: z.strictObject({ name: Line, url: HttpsUrl.optional() }),
    title: Line,
    location: Line.optional(),
    start: PlainMonth,
    /** Absent while the role continues. */
    end: PlainMonth.optional(),
    highlights: z.array(Line).max(5).default([]),
    /** Ids of the work case studies from this role. */
    caseStudies: z.array(Id).default([]),
  })
  .refine((role) => role.end === undefined || role.end >= role.start, {
    message: 'a role ends after it starts',
    path: ['end'],
  });
export type Role = z.infer<typeof Role>;

// ---------------------------------------------------------------------------------------------
// Writing

export const WritingPlatform = z.enum(['medium', 'devto']);
export type WritingPlatform = z.infer<typeof WritingPlatform>;

const WRITING_HOSTS: Readonly<Record<WritingPlatform, string>> = {
  medium: 'medium.com',
  devto: 'dev.to',
};

const isOnPlatform = (platform: WritingPlatform, url: string) =>
  new URL(url).hostname === WRITING_HOSTS[platform];

export const SeriesPart = z.strictObject({ id: Id, part: z.int().positive() });

/**
 * Text in my own words that is shown beside quoted titles, which nakedMetrics skips: no digits and
 * no number words, so it can never carry a claim the receipts guards don't see.
 */
const NUMBERLESS =
  /\d|\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|hundreds?|thousands?|millions?|dozens?)\b/i;
const NumberlessLine = Line.refine((text) => !NUMBERLESS.test(text), {
  message: 'no numbers here: a number needs a fact and <Metric>',
});

export const Series = z.strictObject({
  title: Line,
  /** What the series covers, shown on its page and on /writing. */
  description: NumberlessLine.optional(),
});
export type Series = z.infer<typeof Series>;

/** The theme /writing files an article under; every article has exactly one. */
export const WritingTheme = z.enum([
  'kotlin-multiplatform-in-production',
  'architecture',
  'libraries-and-tools',
  'earlier-android',
]);
export type WritingTheme = z.infer<typeof WritingTheme>;

const Copy = z.strictObject({ platform: WritingPlatform, url: HttpsUrl });

/** An article published elsewhere: /writing lists it and links out; it gets no page here. */
export const ExternalArticle = z
  .strictObject({
    title: Line,
    /** The published subtitle, verbatim; left out where the source has only an excerpt. */
    description: Line.optional(),
    publishedAt: PlainDate,
    platform: WritingPlatform,
    url: HttpsUrl,
    /** The same article on other platforms. */
    alsoOn: z.array(Copy).default([]),
    series: SeriesPart.optional(),
    /** The projects it is about (ids in src/content/projects/), whose pages list it. */
    projects: z.array(Id).default([]),
    /** What a reader gets from it, in my words (the description is the publication's). */
    summary: NumberlessLine.optional(),
    /** Its place among the featured articles, 1 first; Home shows the first three. */
    featured: z.int().positive().optional(),
    theme: WritingTheme,
  })
  .superRefine((article, context) => {
    for (const [index, copy] of [article, ...article.alsoOn].entries()) {
      if (!isOnPlatform(copy.platform, copy.url)) {
        context.addIssue({
          code: 'custom',
          message: `a ${copy.platform} URL must be on ${WRITING_HOSTS[copy.platform]}`,
          path: index === 0 ? ['url'] : ['alsoOn', index - 1, 'url'],
        });
      }
    }
    if (article.alsoOn.some((copy) => copy.platform === article.platform)) {
      context.addIssue({
        code: 'custom',
        message: 'alsoOn lists other platforms only',
        path: ['alsoOn'],
      });
    }
  });
export type ExternalArticle = z.infer<typeof ExternalArticle>;

/**
 * An article written here (MDX frontmatter). The collection is registered when the first article
 * lands; title and description lengths fit search results and dev.to's four-tag limit.
 */
export const Article = z.strictObject({
  title: Line.max(70),
  description: Line.min(50).max(160),
  publishedAt: PlainDate,
  updatedAt: PlainDate.optional(),
  draft: z.boolean().default(false),
  lang: z.enum(['en', 'ne']).default('en'),
  series: SeriesPart.optional(),
  tags: z.array(Id).max(4).default([]),
  /** Copies published elsewhere, each pointing its canonical URL back here. */
  syndication: z
    .array(z.strictObject({ platform: WritingPlatform, url: HttpsUrl, at: PlainDate }))
    .default([]),
});
export type Article = z.infer<typeof Article>;

// ---------------------------------------------------------------------------------------------
// Projects: work, product and library pages, and the archive (MDX frontmatter in projects/)

const ProjectCommon = {
  title: Line,
  /** The one line an index row shows. */
  summary: Line,
  start: PlainYearOrMonth,
  end: PlainYearOrMonth.optional(),
  platforms: z.array(Line).default([]),
  stack: z.array(Line).default([]),
  /** Facts the page cites, so the freshness guard can find the pages that show them. */
  facts: z.array(Id).default([]),
  /** Kept off the site entirely: no row, no page. */
  draft: z.boolean().default(false),
  /** The page's opening sentence: what changed, and my part in it (read by nakedMetrics). */
  outcome: Line.optional(),
  /** The page's meta description; without one, the summary stands in. */
  description: Line.min(50).max(160).optional(),
  /** The picture that stands for it on tiles and as its page's figure: a key in src/lib/covers.ts. */
  cover: Id.optional(),
  /** The pages its "Where next" offers, chosen by hand (project ids). */
  next: z.array(Id).default([]),
  /** "At a glance": up to three facts, each with what it measures, under the page's opening. */
  glance: z
    .array(z.strictObject({ fact: Id, text: Line }))
    .max(3)
    .default([]),
};

/**
 * One piece of work, product, library or early project. Its index lists it; it gets a page of
 * its own once its MDX has a body, so an entry with frontmatter only is a plain row.
 */
export const Project = z
  .discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('work'),
      ...ProjectCommon,
      /** Who the work was for, as the index shows it: "Pathway". */
      organization: Line,
      /** What I did, for the page's summary rail: "Led the 7.x rebuild". */
      role: Line,
      /** `owner-attested` where no record proves the role; the page says so. */
      claim: z.enum(['verified', 'owner-attested']),
      status: z.enum(['live', 'releasing-soon', 'pilot', 'unreleased']),
      /** Made for people at work outside an office (farmers, survey teams, inspectors), often
       * without a network: /work's "Field technology" filter keeps these. */
      fieldTechnology: z.boolean().default(false),
      /** A page this work shares with other work, as one section of it: `field-apps` puts its
       * story on /work/field-apps. Without it, an entry with a body gets a page of its own. */
      sharedPage: z.enum(['field-apps']).optional(),
      /** The app's public store listings, if it has any (the employer's, not mine). */
      availability: z
        .array(Availability)
        .default([])
        .refine(distinctChannels, 'a channel is listed twice'),
    }),
    z.strictObject({ kind: z.literal('product'), ...ProjectCommon, product: Id }),
    z.strictObject({ kind: z.literal('library'), ...ProjectCommon, library: Id }),
    z.strictObject({
      kind: z.literal('archive'),
      ...ProjectCommon,
      status: z.enum(['finished', 'abandoned', 'superseded']),
      /** The public source, where there is one. */
      repository: HttpsUrl.optional(),
    }),
  ])
  .refine(
    ({ start, end }) => {
      if (end === undefined) return true;
      // Compared at the coarser precision: a project from 2021-11 may end in 2021.
      const length = Math.min(start.length, end.length);
      return end.slice(0, length) >= start.slice(0, length);
    },
    { message: 'a project ends after it starts', path: ['end'] },
  );
export type Project = z.infer<typeof Project>;

// ---------------------------------------------------------------------------------------------
// Module graphs (JSON in module-graphs/, trimmed from an Aalekh report by
// scripts/local/aalekh-snapshot.ts)

/** A Gradle project path: `:core:data`. */
const ModulePath = z.string().regex(/^(?::[\w.-]+)+$/, 'expected a Gradle path such as :core:data');

/**
 * A project's module graph as Aalekh extracted it: module paths, their kinds, and the declared
 * dependencies, nothing more. Strict objects, so a report's file paths, owners or dependency
 * versions cannot come along.
 */
export const ModuleGraph = z
  .strictObject({
    project: Line,
    /** The report the graph was trimmed from. */
    source: HttpsUrl,
    extractedOn: PlainDate,
    aalekhVersion: Version,
    modules: z.array(z.strictObject({ path: ModulePath, type: Line })).min(1),
    dependencies: z.array(
      z.strictObject({ from: ModulePath, to: ModulePath, configuration: Line }),
    ),
  })
  .superRefine((graph, context) => {
    const paths = new Set(graph.modules.map((module) => module.path));
    graph.dependencies.forEach((dependency, index) => {
      for (const end of ['from', 'to'] as const) {
        if (!paths.has(dependency[end])) {
          context.addIssue({
            code: 'custom',
            message: `no module ${dependency[end]}`,
            path: ['dependencies', index, end],
          });
        }
      }
    });
  });
export type ModuleGraph = z.infer<typeof ModuleGraph>;

// ---------------------------------------------------------------------------------------------
// Nadira's other pages (MDX in nadira/), under /nadira/

/** A page of Nadira's beyond its main one, such as /nadira/architecture. */
export const NadiraPage = z.strictObject({
  title: Line,
  /** The one-sentence lead under the title, and the page's description. */
  summary: Line,
});
export type NadiraPage = z.infer<typeof NadiraPage>;
