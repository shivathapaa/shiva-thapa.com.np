import { describe, expect, it } from 'vitest';
import { absoluteUrl, isExternalUrl, SITE_URL } from '../../src/lib/urls.ts';

describe('absoluteUrl', () => {
  it('makes a root-relative path absolute, without a trailing slash', () => {
    expect(absoluteUrl('/')).toBe(SITE_URL);
    expect(absoluteUrl('/writing/foo/')).toBe(`${SITE_URL}/writing/foo`);
    expect(absoluteUrl('/nadira')).toBe(`${SITE_URL}/nadira`);
  });

  it('refuses a relative path', () => {
    expect(() => absoluteUrl('nadira')).toThrow('root-relative');
  });
});

describe('isExternalUrl', () => {
  it.each([
    ['https://github.com/shivathapaa', true],
    ['/nadira', false],
    ['#note-1', false],
    [`${SITE_URL}/about`, false],
    ['http://shiva-thapa.com.np/about', true],
  ])('%s: %s', (href, expected) => {
    expect(isExternalUrl(href)).toBe(expected);
  });
});
