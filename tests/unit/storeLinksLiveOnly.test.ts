import { describe, expect, it } from 'vitest';
import { checkStoreLinks, storeAllowances } from '../../guards/src/storeLinksLiveOnly.ts';
import type { SiteContent } from '../../guards/lib/content.ts';
import type { Fact, Link, Product, Project } from '../../src/content/schemas.ts';
import { messages, page } from './guardFixtures.ts';

const live = 'https://play.google.com/store/apps/details?id=com.tallyo.tallyo';
const beta = 'https://play.google.com/store/apps/details?id=com.example.beta';
const content = {
  products: new Map<string, Product>([
    [
      'tallyo',
      {
        name: 'Tallyo',
        availability: [],
        apps: [
          {
            id: 'tallyo',
            name: 'Tallyo',
            availability: [
              { platform: 'android', store: 'google-play', status: 'live', url: live },
              { platform: 'ios', store: 'app-store', status: 'coming-soon' },
            ],
          },
          {
            id: 'beta',
            name: 'Beta',
            availability: [
              {
                platform: 'android',
                store: 'google-play',
                status: 'beta',
                program: 'Open testing',
                url: beta,
              },
            ],
          },
        ],
      },
    ],
  ]),
  facts: new Map<string, Fact>([
    [
      'downloads',
      {
        status: 'verified',
        label: 'Downloads',
        value: 100000,
        unit: 'count',
        display: 'compact',
        asOf: '2026-12-04',
        maxAgeDays: 90,
        source: {
          type: 'store',
          store: 'google-play',
          url: 'https://play.google.com/store/apps/details?id=com.pathway.geokrishi_farm',
        },
      },
    ],
  ]),
  links: new Map<string, Link>([
    [
      'play',
      { label: 'Google Play', url: 'https://play.google.com/store/apps/dev?id=123', kind: 'store' },
    ],
  ]),
  projects: new Map<string, Project>([
    [
      'employer-app',
      {
        kind: 'work',
        title: 'Employer app',
        summary: 'S',
        start: '2024-07',
        platforms: [],
        stack: [],
        facts: [],
        draft: false,
        next: [],
        glance: [],
        organization: 'Pathway',
        role: 'R',
        claim: 'verified',
        status: 'live',
        fieldTechnology: false,
        availability: [
          {
            platform: 'ios',
            store: 'app-store',
            status: 'live',
            url: 'https://apps.apple.com/np/app/id1639308709',
          },
        ],
      },
    ],
  ]),
} as unknown as SiteContent;
const allowed = storeAllowances(content);
const check = (body: string, head = '') =>
  messages(checkStoreLinks(page(body, '/x', head), allowed));
const jsonLd = (data: object) =>
  `<script type="application/ld+json">${JSON.stringify(data)}</script>`;

describe('storeLinksLiveOnly', () => {
  it('allows live and beta listings, store facts and the developer page, however written', () => {
    expect(
      check(
        [
          `<a href="${live}&hl=en">Tallyo</a>`,
          `<a href="${beta}">Beta</a>`,
          '<a href="https://play.google.com/store/apps/details?id=com.pathway.geokrishi_farm&gl=NP">GeoKrishi</a>',
          '<a href="https://play.google.com/store/apps/dev?id=123">Developer</a>',
        ].join(''),
      ),
    ).toEqual([]);
  });

  it('allows the live listing of a work project', () => {
    expect(
      check('<a href="https://apps.apple.com/us/app/some-slug/id1639308709">App Store</a>'),
    ).toEqual([]);
  });

  it('fails a link to a listing nothing vouches for', () => {
    expect(check('<a href="https://apps.apple.com/np/app/tallyo/id999">App Store</a>')).toEqual([
      'store link https://apps.apple.com/np/app/tallyo/id999: no live or beta availability, store fact or store link names it',
    ]);
  });

  it('allows JSON-LD offers for live channels only', () => {
    expect(check('', jsonLd({ offers: [{ '@type': 'Offer', url: live }] }))).toEqual([]);
    expect(check('', jsonLd({ '@graph': [{ offers: { url: beta } }] }))).toEqual([
      `JSON-LD offers ${beta}, which is not a live channel`,
    ]);
    expect(check('', jsonLd({ offers: { price: '0' } }))).toEqual([
      'a JSON-LD offer has no url to check',
    ]);
  });
});
