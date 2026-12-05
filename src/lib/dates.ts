/**
 * Dates in both calendars, computed at build time. Content dates are plain `YYYY-MM-DD` strings
 * (src/content/schemas.ts), so no time zone can shift a day. Bikram Sambat comes from my
 * own engine, @nepali-date-picker/core, whose tables match its Kotlin, Swift and Python builds.
 */
import { convertAdToBs, formatBsDateByPattern } from '@nepali-date-picker/core';

export interface DateParts {
  readonly year: number;
  /** 1–12. */
  readonly month: number;
  readonly day: number;
}

/** Splits `2026-12-04` into numbers; throws on anything that is not a real calendar date. */
export function parsePlainDate(iso: string): DateParts {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  const date = new Date(`${iso}T00:00:00Z`);
  if (!match || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso) {
    throw new Error(`not a calendar date: ${iso}`);
  }
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

const AD_FORMATS = {
  short: new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }),
  long: new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }),
};

/** `2026-12-04` → "4 Dec 2026" (short) or "4 December 2026" (long). */
export function formatAd(iso: string, style: 'short' | 'long' = 'short'): string {
  parsePlainDate(iso);
  return AD_FORMATS[style].format(new Date(`${iso}T00:00:00Z`));
}

/** The Bikram Sambat date of an AD date: `2026-12-04` → { year: 2083, month: 8, day: 18 }. */
export function toBs(iso: string): DateParts {
  const { year, month, day } = parsePlainDate(iso);
  const bs = convertAdToBs(year, month, day);
  return { year: bs.year, month: bs.month, day: bs.dayOfMonth };
}

/**
 * The Bikram Sambat date, written out: "18 Mangsir 2083", or "१८ मंसिर २०८३" with `ne`
 * (Devanagari digits and month names).
 */
export function formatBs(iso: string, language: 'en' | 'ne' = 'en'): string {
  const { year, month, day } = toBs(iso);
  return formatBsDateByPattern(
    'd MMMM yyyy',
    year,
    month,
    day,
    language === 'ne' ? 'NEPALI' : 'ENGLISH',
  );
}
