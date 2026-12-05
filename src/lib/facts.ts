/**
 * Facts as the reader sees them: the value written out, and where it was read and when. Pure
 * functions over the Fact schema, so the guards, the tests and <Metric> agree on every string.
 */
import type { Fact, Source, VerifiedFact } from '../content/schemas.ts';
import { STORE_NAMES } from './availability.ts';
import { formatAd } from './dates.ts';

export const REGISTRY_NAMES = {
  'maven-central': 'Maven Central',
  'gradle-plugin-portal': 'Gradle Plugin Portal',
  npm: 'npm',
  pypi: 'PyPI',
  'pub-dev': 'pub.dev',
} as const;

const NUMBER = new Intl.NumberFormat('en-GB');
// en-US for the capital K and M that store badges use ("100K+").
const COMPACT = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumSignificantDigits: 2,
});

const UNIT_SUFFIX: Readonly<Record<VerifiedFact['unit'], string>> = {
  count: '',
  percent: '%',
  // A no-break space keeps the value and its unit on one line.
  ms: '\u00a0ms',
  megabytes: '\u00a0MB',
};

/** Rounds a whole number down to two significant figures: 3,138 → 3,100; 57 → 57. */
export function floorSignificant(value: number): number {
  const digits = String(Math.trunc(value)).length;
  const step = 10 ** Math.max(0, digits - 2);
  return Math.floor(value / step) * step;
}

/**
 * The value as written on the page: "3,138" (exact), "3,100+" (floor), "100K+" (compact), with
 * the unit: "93%", "1,118 ms", "5.9 MB". A rounded value always ends in "+": it was at least
 * that on its as-of date, and counts only grow.
 */
export function formatFactValue(fact: VerifiedFact): string {
  const suffix = UNIT_SUFFIX[fact.unit];
  switch (fact.display) {
    case 'exact':
      return `${NUMBER.format(fact.value)}${suffix}`;
    case 'floor':
      return `${NUMBER.format(floorSignificant(fact.value))}+${suffix}`;
    case 'compact':
      return `${COMPACT.format(floorSignificant(fact.value))}+${suffix}`;
  }
}

/** The fact <Metric fact="id"> may render; anything else fails the build with the reason. */
export function requireVerified(id: string, fact: Fact | undefined): VerifiedFact {
  if (fact === undefined) {
    throw new Error(`<Metric fact="${id}">: there is no fact "${id}" in src/content/facts.yaml.`);
  }
  if (fact.status !== 'verified') {
    throw new Error(
      `<Metric fact="${id}">: "${id}" is pending evidence and cannot render. ${fact.note}`,
    );
  }
  return fact;
}

export interface SourceDescription {
  /** Who or what the value was read from: "Google Play", "Nadira repository (private)". */
  readonly name: string;
  /** Where a reader can check it; absent for a private repository. */
  readonly href?: string;
  /** How it was counted, where that is not obvious from the source. */
  readonly method?: string;
}

function hostName(url: string): string {
  const host = new URL(url).hostname.replace(/^www\./, '');
  return host === 'github.com' ? 'GitHub' : host;
}

export function describeSource(source: Source): SourceDescription {
  switch (source.type) {
    case 'url':
      return { name: source.title ?? hostName(source.url), href: source.url };
    case 'registry':
      return { name: REGISTRY_NAMES[source.registry], href: source.url };
    case 'store':
      return { name: STORE_NAMES[source.store], href: source.url };
    case 'public-repo':
      return { name: hostName(source.url), href: source.url, method: source.method };
    case 'private-repo':
      return { name: source.label, method: source.method };
  }
}

/** "checked 4 Dec 2026": when the value was read. */
export function checkedOn(fact: VerifiedFact): string {
  return `checked ${formatAd(fact.asOf)}`;
}
