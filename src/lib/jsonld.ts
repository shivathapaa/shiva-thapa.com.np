/**
 * Structured data (JSON-LD), typed with schema-dts. Built from content, never typed by hand, so
 * it cannot say more than the pages do: an app gets `offers` only for channels that are live, and
 * never a price. Pages hand these to Base.astro, which adds the breadcrumbs; seoCompleteness
 * checks that each kind of page carries its kind of data.
 */
import type {
  BreadcrumbList,
  Offer,
  Person as PersonLd,
  ProfilePage,
  SoftwareApplication,
  SoftwareSourceCode,
  WebSite,
  WithContext,
} from 'schema-dts';
import type { Availability, Library, Link, Person, Platform } from '../content/schemas.ts';
import { absoluteUrl, SITE_URL } from './urls.ts';

const OPERATING_SYSTEMS: Readonly<Record<Platform, string>> = {
  android: 'Android',
  'wear-os': 'Wear OS',
  'android-auto': 'Android Auto',
  ios: 'iOS',
  ipados: 'iPadOS',
  macos: 'macOS',
  windows: 'Windows',
  linux: 'Linux',
};

const PERSON_ID = `${SITE_URL}/#person`;

/** The person as a node, for the documents that describe him. */
function personNode(person: Person, links: readonly Link[]): Exclude<PersonLd, string> {
  return {
    '@type': 'Person',
    '@id': PERSON_ID,
    name: person.name,
    alternateName: person.alternateName,
    url: SITE_URL,
    jobTitle: person.jobTitle,
    email: `mailto:${person.email}`,
    address: {
      '@type': 'PostalAddress',
      addressLocality: person.locality,
      addressCountry: person.country,
    },
    knowsAbout: [...person.knowsAbout],
    seeks: { '@type': 'Demand', description: person.seeks },
    sameAs: links.filter((link) => link.kind === 'profile').map((link) => link.url),
  };
}

export function personJsonLd(person: Person, links: readonly Link[]): WithContext<PersonLd> {
  return { '@context': 'https://schema.org', ...personNode(person, links) };
}

/** The profile page (/about): the person is its main entity. */
export function profilePageJsonLd(
  path: string,
  person: Person,
  links: readonly Link[],
): WithContext<ProfilePage> {
  return {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    url: absoluteUrl(path),
    mainEntity: personNode(person, links),
  };
}

export function websiteJsonLd(person: Person): WithContext<WebSite> {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    url: SITE_URL,
    name: person.name,
    author: { '@id': PERSON_ID },
    inLanguage: 'en',
  };
}

export interface AppDescription {
  readonly name: string;
  /** The page on this site about the app (with a fragment for one app of a family). */
  readonly path: string;
  readonly description?: string;
  readonly availability: readonly Availability[];
}

/**
 * An app. Only live channels count: they are its `offers` and its operating systems, so a
 * platform that is coming soon is never claimed. With none live, neither property appears.
 */
export function appJsonLd(app: AppDescription): WithContext<SoftwareApplication> {
  const live = app.availability.filter((channel) => channel.status === 'live');
  const offers: Offer[] = live.map((channel) => ({
    '@type': 'Offer',
    url: channel.url,
    availability: 'https://schema.org/InStock',
  }));
  const systems = [...new Set(live.map((channel) => OPERATING_SYSTEMS[channel.platform]))];
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: app.name,
    url: absoluteUrl(app.path),
    ...(app.description === undefined ? {} : { description: app.description }),
    ...(systems.length > 0 ? { operatingSystem: systems.join(', ') } : {}),
    author: { '@id': PERSON_ID },
    ...(offers.length > 0 ? { offers } : {}),
  };
}

export interface SourceCodeDescription {
  readonly name: string;
  /** The library's page on this site. */
  readonly path: string;
  readonly description: string;
  readonly library: Library;
}

/** A library: its repository, license and latest version, from src/content/libraries/. */
export function sourceCodeJsonLd(code: SourceCodeDescription): WithContext<SoftwareSourceCode> {
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareSourceCode',
    name: code.name,
    url: absoluteUrl(code.path),
    description: code.description,
    codeRepository: code.library.repository,
    license: `https://spdx.org/licenses/${code.library.license}`,
    version: code.library.latest.version,
    author: { '@id': PERSON_ID },
  };
}

/** The trail from the home page to `path`, one crumb per level. */
export function breadcrumbJsonLd(
  trail: readonly { readonly name: string; readonly path: string }[],
): WithContext<BreadcrumbList> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((crumb, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: crumb.name,
      item: absoluteUrl(crumb.path),
    })),
  };
}

/** JSON for a `<script type="application/ld+json">`: `<` is escaped so no string can end it. */
export function serializeJsonLd(data: object): string {
  return JSON.stringify(data).replaceAll('<', '\\u003c');
}
