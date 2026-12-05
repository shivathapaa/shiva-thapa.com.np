/**
 * Structured data (JSON-LD), typed with schema-dts. Built from content, never typed by hand, so
 * it cannot say more than the pages do: an app gets `offers` only for channels that are live.
 */
import type {
  BreadcrumbList,
  Offer,
  Person as PersonLd,
  SoftwareApplication,
  WebSite,
  WithContext,
} from 'schema-dts';
import type { Availability, Link, Person, Platform } from '../content/schemas.ts';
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

export function personJsonLd(person: Person, links: readonly Link[]): WithContext<PersonLd> {
  return {
    '@context': 'https://schema.org',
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
  /** The page on this site about the app. */
  readonly path: string;
  readonly availability: readonly Availability[];
}

/** An app. `offers` lists live channels only; with none, there is no `offers` at all. */
export function appJsonLd(app: AppDescription): WithContext<SoftwareApplication> {
  const offers: Offer[] = app.availability
    .filter((channel) => channel.status === 'live')
    .map((channel) => ({
      '@type': 'Offer',
      url: channel.url,
      availability: 'https://schema.org/InStock',
    }));
  const systems = [
    ...new Set(app.availability.map((channel) => OPERATING_SYSTEMS[channel.platform])),
  ];
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: app.name,
    url: absoluteUrl(app.path),
    operatingSystem: systems.join(', '),
    author: { '@id': PERSON_ID },
    ...(offers.length > 0 ? { offers } : {}),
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
