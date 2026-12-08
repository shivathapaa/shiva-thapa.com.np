import { describe, expect, it } from 'vitest';
import { CONTACT, SECTIONS, isCurrent } from '../../src/components/layout/navigation.ts';

const products = SECTIONS.find((item) => item.label === 'Products');

describe('isCurrent', () => {
  it.each([
    ['/work', '/work', true],
    ['/work', '/work/geokrishi-farm', true],
    ['/work', '/work.html', true],
    ['/work', '/workshop', false],
    ['/contact', '/', false],
  ])('%s is current at %s: %s', (href, pathname, expected) => {
    expect(isCurrent({ href, label: href, description: href }, pathname)).toBe(expected);
  });

  it('counts the Nadira pages as Products', () => {
    expect(products && isCurrent(products, '/nadira/architecture')).toBe(true);
    expect(isCurrent(CONTACT, '/nadira')).toBe(false);
  });
});
