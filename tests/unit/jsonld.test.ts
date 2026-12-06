import { describe, expect, it } from 'vitest';
import type { Library, Link, Person } from '../../src/content/schemas.ts';
import {
  appJsonLd,
  breadcrumbJsonLd,
  personJsonLd,
  profilePageJsonLd,
  serializeJsonLd,
  sourceCodeJsonLd,
  websiteJsonLd,
} from '../../src/lib/jsonld.ts';

const person: Person = {
  name: 'Shiva Thapa',
  alternateName: 'शिव थापा',
  jobTitle: 'Android & Kotlin Multiplatform Engineer',
  locality: 'Kathmandu',
  country: 'Nepal',
  timeZone: 'Asia/Kathmandu',
  email: 'hello@shiva-thapa.com.np',
  seeks: 'Individual-contributor roles: remote, or relocation.',
  knowsAbout: ['Kotlin'],
  skills: { core: ['Kotlin'], working: [], exploring: [] },
  education: [],
};
const links: Link[] = [
  { label: 'GitHub', url: 'https://github.com/shivathapaa', kind: 'profile', footer: 1 },
  { label: 'npm', url: 'https://www.npmjs.com/~shivathapaa', kind: 'registry' },
];

describe('JSON-LD', () => {
  it('describes the person, with profiles as sameAs', () => {
    expect(personJsonLd(person, links)).toMatchInlineSnapshot(`
      {
        "@context": "https://schema.org",
        "@id": "https://shiva-thapa.com.np/#person",
        "@type": "Person",
        "address": {
          "@type": "PostalAddress",
          "addressCountry": "Nepal",
          "addressLocality": "Kathmandu",
        },
        "alternateName": "शिव थापा",
        "email": "mailto:hello@shiva-thapa.com.np",
        "jobTitle": "Android & Kotlin Multiplatform Engineer",
        "knowsAbout": [
          "Kotlin",
        ],
        "name": "Shiva Thapa",
        "sameAs": [
          "https://github.com/shivathapaa",
        ],
        "seeks": {
          "@type": "Demand",
          "description": "Individual-contributor roles: remote, or relocation.",
        },
        "url": "https://shiva-thapa.com.np",
      }
    `);
    expect(websiteJsonLd(person)).toMatchObject({
      '@type': 'WebSite',
      author: { '@id': expect.stringContaining('#person') },
    });
  });

  it('gives an unreleased app no offers and claims no platform', () => {
    const app = appJsonLd({
      name: 'Nadira',
      path: '/nadira',
      description: 'A music player for the music you own.',
      availability: [
        { platform: 'android', store: 'google-play', status: 'coming-soon' },
        { platform: 'ios', store: 'app-store', status: 'coming-soon' },
      ],
    });
    expect(app).not.toHaveProperty('offers');
    expect(app).not.toHaveProperty('operatingSystem');
    expect(app).toMatchObject({
      url: 'https://shiva-thapa.com.np/nadira',
      description: 'A music player for the music you own.',
    });
  });

  it('offers a live app only where it is live', () => {
    const url = 'https://play.google.com/store/apps/details?id=com.tallyo.tallyo';
    const app = appJsonLd({
      name: 'Tallyo',
      path: '/products/tallyo',
      availability: [
        { platform: 'android', store: 'google-play', status: 'live', url },
        { platform: 'ios', store: 'app-store', status: 'coming-soon' },
      ],
    });
    expect(app).toHaveProperty('offers', [
      { '@type': 'Offer', url, availability: 'https://schema.org/InStock' },
    ]);
    // iOS is coming soon: not an operating system the app runs on yet.
    expect(app).toHaveProperty('operatingSystem', 'Android');
  });

  it('describes the person as the main entity of the profile page', () => {
    const page = profilePageJsonLd('/about', person, links);
    expect(page).toMatchObject({
      '@type': 'ProfilePage',
      url: 'https://shiva-thapa.com.np/about',
      mainEntity: { '@type': 'Person', '@id': 'https://shiva-thapa.com.np/#person' },
    });
    expect(page.mainEntity).not.toHaveProperty('@context');
  });

  it('describes a library by its repository, license and latest version', () => {
    const library: Library = {
      name: 'Aalekh',
      repository: 'https://github.com/shivathapaa/Aalekh',
      license: 'Apache-2.0',
      requires: [],
      latest: { version: '0.7.0', releasedOn: '2026-09-02', verifiedOn: '2026-12-04' },
      channels: [{ type: 'gradle-plugin-portal', pluginId: 'io.github.shivathapaa.aalekh' }],
    };
    expect(
      sourceCodeJsonLd({
        name: 'Aalekh',
        path: '/open-source/aalekh',
        description: 'A Gradle plugin.',
        library,
      }),
    ).toEqual({
      '@context': 'https://schema.org',
      '@type': 'SoftwareSourceCode',
      name: 'Aalekh',
      url: 'https://shiva-thapa.com.np/open-source/aalekh',
      description: 'A Gradle plugin.',
      codeRepository: 'https://github.com/shivathapaa/Aalekh',
      license: 'https://spdx.org/licenses/Apache-2.0',
      version: '0.7.0',
      author: { '@id': 'https://shiva-thapa.com.np/#person' },
    });
  });

  it('builds a breadcrumb trail of absolute URLs', () => {
    expect(
      breadcrumbJsonLd([
        { name: 'Home', path: '/' },
        { name: 'Products', path: '/products' },
      ]).itemListElement,
    ).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://shiva-thapa.com.np' },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'Products',
        item: 'https://shiva-thapa.com.np/products',
      },
    ]);
  });

  it('serialises without a way to close the script element', () => {
    expect(serializeJsonLd({ name: '</script><b>' })).toBe('{"name":"\\u003c/script>\\u003cb>"}');
  });
});
