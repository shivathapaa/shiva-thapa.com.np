import { describe, expect, it } from 'vitest';
import type { Availability } from '../../src/content/schemas.ts';
import {
  bestStatus,
  isStoreListing,
  listingKey,
  productChannels,
  storeRows,
} from '../../src/lib/availability.ts';

const play = 'https://play.google.com/store/apps/details?id=com.example.app';

describe('storeRows', () => {
  it('groups platforms that share a store and a state, in order of appearance', () => {
    const channels: Availability[] = [
      { platform: 'android', store: 'google-play', status: 'coming-soon' },
      { platform: 'ios', store: 'app-store', status: 'coming-soon' },
      { platform: 'wear-os', store: 'google-play', status: 'coming-soon' },
      { platform: 'ipados', store: 'app-store', status: 'coming-soon' },
    ];
    expect(storeRows(channels)).toEqual([
      { store: 'google-play', status: 'coming-soon', platforms: ['android', 'wear-os'] },
      { store: 'app-store', status: 'coming-soon', platforms: ['ios', 'ipados'] },
    ]);
  });

  it('keeps the URL of live channels only, and splits rows by state', () => {
    const channels: Availability[] = [
      { platform: 'android', store: 'google-play', status: 'live', url: play },
      { platform: 'wear-os', store: 'google-play', status: 'coming-soon' },
    ];
    expect(storeRows(channels)).toEqual([
      { store: 'google-play', status: 'live', url: play, platforms: ['android'] },
      { store: 'google-play', status: 'coming-soon', platforms: ['wear-os'] },
    ]);
  });
});

describe('listingKey', () => {
  it('matches a Play listing however its URL is written', () => {
    expect(listingKey(`${play}&hl=en&gl=US`)).toBe('google-play:com.example.app');
    expect(listingKey('https://play.google.com/store/apps/details?hl=ne&id=com.example.app')).toBe(
      'google-play:com.example.app',
    );
    expect(listingKey('https://play.google.com/store/apps/dev?id=123')).toBe(
      'google-play-developer:123',
    );
  });

  it('matches an App Store listing by its id, whatever the country and slug', () => {
    expect(listingKey('https://apps.apple.com/np/app/some-name/id1639308709')).toBe(
      'app-store:1639308709',
    );
    expect(listingKey('https://apps.apple.com/app/id1639308709?uo=4')).toBe('app-store:1639308709');
  });

  it('compares other URLs without fragment or trailing slash', () => {
    expect(listingKey('https://example.org/download/#top')).toBe('https://example.org/download');
  });
});

describe('isStoreListing', () => {
  it.each([
    [play, true],
    ['https://apps.apple.com/np/app/id1', true],
    ['https://galaxy.store/nadira', true],
    ['https://play.google.com/about/', false],
    ['https://github.com/shivathapaa', false],
    ['/nadira', false],
  ])('%s: %s', (href, expected) => {
    expect(isStoreListing(href)).toBe(expected);
  });
});

describe('bestStatus and productChannels', () => {
  const soon: Availability = { platform: 'ios', store: 'app-store', status: 'coming-soon' };
  const live: Availability = {
    platform: 'android',
    store: 'google-play',
    status: 'live',
    url: 'https://play.google.com/store/apps/details?id=a',
  };

  it('is as available as the most available channel', () => {
    expect(bestStatus([soon])).toBe('coming-soon');
    expect(bestStatus([soon, live])).toBe('live');
    expect(bestStatus([])).toBe('coming-soon');
  });

  it('gathers a product’s own channels and its apps’', () => {
    expect(productChannels({ availability: [soon], apps: [{ availability: [live] }] })).toEqual([
      soon,
      live,
    ]);
  });
});
