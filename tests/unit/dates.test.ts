import { describe, expect, it } from 'vitest';
import { formatAd, formatBs, parsePlainDate, toBs } from '../../src/lib/dates.ts';

describe('Bikram Sambat dates', () => {
  // Pairs from the engine's own tests (NepaliDateConverterTests.kt) and the 2026-12-04 check.
  it.each([
    ['2022-04-14', { year: 2079, month: 1, day: 1 }],
    ['2025-04-14', { year: 2082, month: 1, day: 1 }],
    ['1943-04-14', { year: 2000, month: 1, day: 1 }],
    ['2026-12-04', { year: 2083, month: 8, day: 18 }],
  ])('%s AD is %o BS', (ad, bs) => {
    expect(toBs(ad)).toEqual(bs);
  });

  it('writes the date out in English and in Nepali', () => {
    expect(formatBs('2026-12-04')).toBe('18 Mangsir 2083');
    expect(formatBs('2026-12-04', 'ne')).toBe('१८ मंसिर २०८३');
  });
});

describe('AD dates', () => {
  it('writes the date out, short or long, whatever the local time zone', () => {
    expect(formatAd('2026-12-04')).toBe('4 Dec 2026');
    expect(formatAd('2026-01-01', 'long')).toBe('1 January 2026');
  });

  it('rejects anything that is not a calendar date', () => {
    expect(parsePlainDate('2024-02-29')).toEqual({ year: 2024, month: 2, day: 29 });
    for (const bad of ['2026-02-30', '2026-13-01', '26-12-04', '2026-12-04T00:00:00Z']) {
      expect(() => parsePlainDate(bad), bad).toThrow('not a calendar date');
    }
  });
});
