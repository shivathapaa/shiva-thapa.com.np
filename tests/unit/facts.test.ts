import { describe, expect, it } from 'vitest';
import type { Fact, VerifiedFact } from '../../src/content/schemas.ts';
import {
  checkedOn,
  describeSource,
  floorSignificant,
  formatFactValue,
  requireVerified,
} from '../../src/lib/facts.ts';

const fact = (overrides: Partial<VerifiedFact>): VerifiedFact => ({
  status: 'verified',
  label: 'A count',
  value: 3138,
  unit: 'count',
  display: 'exact',
  asOf: '2026-12-03',
  maxAgeDays: 30,
  source: { type: 'private-repo', label: 'A repository (private)', method: 'git rev-list --count' },
  ...overrides,
});

describe('floorSignificant', () => {
  it.each([
    [3138, 3100],
    [57, 57],
    [6, 6],
    [100000, 100000],
    [129999, 120000],
    [0, 0],
  ])('%d → %d', (value, expected) => {
    expect(floorSignificant(value)).toBe(expected);
  });
});

describe('formatFactValue', () => {
  it.each<[Partial<VerifiedFact>, string]>([
    [{ display: 'exact' }, '3,138'],
    [{ display: 'floor' }, '3,100+'],
    [{ display: 'compact', value: 100000 }, '100K+'],
    [{ display: 'compact', value: 1520000 }, '1.5M+'],
    [{ display: 'floor', value: 57 }, '57+'],
    [{ unit: 'percent', value: 92.97 }, '92.97%'],
    [{ unit: 'ms', value: 1118 }, '1,118\u00a0ms'],
    [{ unit: 'megabytes', value: 5.9 }, '5.9\u00a0MB'],
  ])('%o → %s', (overrides, expected) => {
    expect(formatFactValue(fact(overrides))).toBe(expected);
  });
});

describe('requireVerified', () => {
  const pending: Fact = { status: 'pending-evidence', label: 'A claim', note: 'Needs a source.' };

  it('returns a verified fact', () => {
    expect(requireVerified('a', fact({}))).toEqual(fact({}));
  });

  it('fails on a missing or pending fact, naming it', () => {
    expect(() => requireVerified('nope', undefined)).toThrow('there is no fact "nope"');
    expect(() => requireVerified('claim', pending)).toThrow(
      '"claim" is pending evidence and cannot render. Needs a source.',
    );
  });
});

describe('describeSource', () => {
  it('links every source a stranger can check', () => {
    expect(
      describeSource({
        type: 'store',
        store: 'google-play',
        url: 'https://play.google.com/store/apps/details?id=x',
      }),
    ).toEqual({ name: 'Google Play', href: 'https://play.google.com/store/apps/details?id=x' });
    expect(
      describeSource({ type: 'registry', registry: 'pypi', url: 'https://pypi.org/project/x/' }),
    ).toEqual({ name: 'PyPI', href: 'https://pypi.org/project/x/' });
    expect(
      describeSource({ type: 'public-repo', url: 'https://github.com/a/b', method: 'stars' }),
    ).toEqual({ name: 'GitHub', href: 'https://github.com/a/b', method: 'stars' });
    expect(describeSource({ type: 'url', url: 'https://www.example.org/a' })).toEqual({
      name: 'example.org',
      href: 'https://www.example.org/a',
    });
  });

  it('names a private repository without a link', () => {
    expect(
      describeSource({ type: 'private-repo', label: 'Nadira (private)', method: 'git log' }),
    ).toEqual({ name: 'Nadira (private)', method: 'git log' });
  });

  it('says when the value was read', () => {
    expect(checkedOn(fact({ asOf: '2026-12-04' }))).toBe('checked 4 Dec 2026');
  });
});
