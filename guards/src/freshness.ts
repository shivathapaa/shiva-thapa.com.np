import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Fact, Library } from '../../src/content/schemas.ts';
import { parse } from '../lib/html.ts';
import type { Finding, Guard } from '../types.ts';

/**
 * Numbers age. A verified fact older than its `maxAgeDays` warns; older than twice that, it fails
 * the build where it is shown on Home or Work, the pages people judge first. A library version
 * checked more than 90 days ago warns. And security.txt must not expire within 30 days, so a
 * deploy never ships one that is about to lapse.
 */

export const LIBRARY_MAX_AGE_DAYS = 90;
export const SECURITY_TXT_MIN_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole days from `from` to `to`, both YYYY-MM-DD. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/** Pages people judge first: a stale number there fails the build. */
const isFirstLook = (route: string) =>
  route === '/' || route === '/work' || route.startsWith('/work/');

/** `shownOn` maps a fact's id to the routes that render it. */
export function checkFactAges(
  facts: ReadonlyMap<string, Fact>,
  shownOn: ReadonlyMap<string, readonly string[]>,
  today: string,
): Finding[] {
  const findings: Finding[] = [];
  for (const [id, fact] of facts) {
    if (fact.status !== 'verified') continue;
    const age = daysBetween(fact.asOf, today);
    if (age <= fact.maxAgeDays) continue;
    const routes = shownOn.get(id) ?? [];
    const failing = age > 2 * fact.maxAgeDays ? routes.filter(isFirstLook) : [];
    const where = failing.length > 0 ? `, and it is shown on ${failing.join(', ')}` : '';
    findings.push({
      file: 'src/content/facts.yaml',
      origin: 'source',
      level: failing.length > 0 ? 'error' : 'warning',
      message: `${id} was checked on ${fact.asOf}, ${age} days ago (it stands for ${fact.maxAgeDays})${where}: re-check it and update its value and asOf`,
    });
  }
  return findings;
}

export function checkLibraryAges(
  libraries: ReadonlyMap<string, Library>,
  today: string,
): Finding[] {
  return [...libraries]
    .filter(([, library]) => daysBetween(library.latest.verifiedOn, today) > LIBRARY_MAX_AGE_DAYS)
    .map(([id, library]) => ({
      file: `src/content/libraries/${id}.yaml`,
      origin: 'source' as const,
      level: 'warning' as const,
      message: `${library.name} ${library.latest.version} was last checked against its registries on ${library.latest.verifiedOn}, more than ${LIBRARY_MAX_AGE_DAYS} days ago`,
    }));
}

/** `text` is the built /.well-known/security.txt, or undefined when there is none. */
export function checkSecurityTxt(text: string | undefined, today: Date): Finding[] {
  const file = '.well-known/security.txt';
  const error = (message: string): Finding[] => [{ file, level: 'error', message }];
  if (text === undefined) return error('there is no security.txt');
  const expires = /^Expires:\s*(\S+)\s*$/m.exec(text)?.[1];
  const time = expires === undefined ? Number.NaN : Date.parse(expires);
  if (Number.isNaN(time)) return error('security.txt has no Expires date that parses');
  const days = Math.floor((time - today.getTime()) / DAY_MS);
  return days < SECURITY_TXT_MIN_DAYS
    ? error(`security.txt expires on ${expires}, in ${days} days: rebuild before deploying`)
    : [];
}

export const freshness: Guard = {
  name: 'freshness',
  description:
    'Facts past their age warn, and fail on Home and Work past twice it; library versions checked over 90 days ago warn; security.txt is valid for 30 more days.',
  run({ distDir, pages, content }) {
    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    const shownOn = new Map<string, string[]>();
    for (const page of pages) {
      for (const element of parse(page.html).querySelectorAll('[data-fact]')) {
        const id = element.getAttribute('data-fact') ?? '';
        shownOn.set(id, [...new Set([...(shownOn.get(id) ?? []), page.route])]);
      }
    }
    const securityFile = path.join(distDir, '.well-known', 'security.txt');
    return [
      ...checkFactAges(content.facts, shownOn, today),
      ...checkLibraryAges(content.libraries, today),
      ...checkSecurityTxt(
        existsSync(securityFile) ? readFileSync(securityFile, 'utf8') : undefined,
        now,
      ),
    ];
  },
};
