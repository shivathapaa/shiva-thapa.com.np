import { describe, expect, it } from 'vitest';
import type { Link, Person } from '../../src/content/schemas.ts';
import {
  appJsonLd,
  breadcrumbJsonLd,
  personJsonLd,
  serializeJsonLd,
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

  it('gives an unreleased app no offers at all', () => {
    const app = appJsonLd({
      name: 'Nadira',
      path: '/nadira',
      availability: [
        { platform: 'android', store: 'google-play', status: 'coming-soon' },
        { platform: 'ios', store: 'app-store', status: 'coming-soon' },
      ],
    });
    expect(app).not.toHaveProperty('offers');
    expect(app).toMatchObject({
      url: 'https://shiva-thapa.com.np/nadira',
      operatingSystem: 'Android, iOS',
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
