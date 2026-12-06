import { describe, expect, it } from 'vitest';
import {
  checkFactAges,
  checkLibraryAges,
  checkSecurityTxt,
  daysBetween,
} from '../../guards/src/freshness.ts';
import type { Fact, Library } from '../../src/content/schemas.ts';

const fact = (asOf: string, maxAgeDays = 30): Fact => ({
  status: 'verified',
  label: 'Commits',
  value: 3144,
  unit: 'count',
  display: 'floor',
  asOf,
  maxAgeDays,
  source: { type: 'private-repo', label: 'Nadira', method: 'git rev-list --count' },
});

const levels = (findings: readonly { level: string; message: string }[]) =>
  findings.map((finding) => `${finding.level}: ${finding.message}`);

describe('daysBetween', () => {
  it('counts whole days, across months and years', () => {
    expect(daysBetween('2026-12-05', '2026-12-05')).toBe(0);
    expect(daysBetween('2026-11-30', '2027-01-01')).toBe(32);
  });
});

describe('checkFactAges', () => {
  const facts = new Map<string, Fact>([
    ['fresh', fact('2026-12-01')],
    ['stale', fact('2026-11-01')],
    ['very-stale', fact('2026-09-01')],
    ['pending', { status: 'pending-evidence', label: 'Downloads', note: 'A Play Console export' }],
  ]);

  it('passes facts within their age, and leaves pending facts alone', () => {
    expect(checkFactAges(new Map([...facts].slice(0, 1)), new Map(), '2026-12-05')).toEqual([]);
    expect(checkFactAges(new Map([...facts].slice(3)), new Map(), '2026-12-05')).toEqual([]);
  });

  it('warns past the age, and fails past twice it on Home or Work only', () => {
    const shownOn = new Map([
      ['stale', ['/']],
      ['very-stale', ['/work/geokrishi-farm', '/about']],
    ]);
    expect(levels(checkFactAges(facts, shownOn, '2026-12-05'))).toEqual([
      'warning: stale was checked on 2026-11-01, 34 days ago (it stands for 30): re-check it and update its value and asOf',
      'error: very-stale was checked on 2026-09-01, 95 days ago (it stands for 30), and it is shown on /work/geokrishi-farm: re-check it and update its value and asOf',
    ]);
  });

  it('only warns about a very stale fact shown elsewhere', () => {
    const findings = checkFactAges(
      new Map([['very-stale', fact('2026-09-01')]]),
      new Map([['very-stale', ['/about']]]),
      '2026-12-05',
    );
    expect(findings.map((finding) => finding.level)).toEqual(['warning']);
  });
});

describe('checkLibraryAges', () => {
  it('warns about a version last checked over 90 days ago', () => {
    const library = (verifiedOn: string): Library => ({
      name: 'Aalekh',
      repository: 'https://github.com/shivathapaa/Aalekh',
      license: 'Apache-2.0',
      requires: [],
      latest: { version: '0.7.0', releasedOn: '2026-09-02', verifiedOn },
      channels: [{ type: 'gradle-plugin-portal', pluginId: 'io.github.shivathapaa.aalekh' }],
    });
    expect(checkLibraryAges(new Map([['aalekh', library('2026-12-04')]]), '2027-03-04')).toEqual(
      [],
    );
    expect(
      levels(checkLibraryAges(new Map([['aalekh', library('2026-12-04')]]), '2027-03-05')),
    ).toEqual([
      'warning: Aalekh 0.7.0 was last checked against its registries on 2026-12-04, more than 90 days ago',
    ]);
  });
});

describe('checkSecurityTxt', () => {
  const today = new Date('2026-12-05T12:00:00Z');
  const text = (expires: string) => `Contact: mailto:a@b.c\nExpires: ${expires}\n`;

  it('passes a file valid for 30 days more', () => {
    expect(checkSecurityTxt(text('2027-06-03T00:00:00.000Z'), today)).toEqual([]);
  });

  it('fails one that expires soon, has no date, or is missing', () => {
    expect(levels(checkSecurityTxt(text('2026-12-20T00:00:00.000Z'), today))).toEqual([
      'error: security.txt expires on 2026-12-20T00:00:00.000Z, in 14 days: rebuild before deploying',
    ]);
    expect(levels(checkSecurityTxt('Contact: mailto:a@b.c\n', today))).toEqual([
      'error: security.txt has no Expires date that parses',
    ]);
    expect(levels(checkSecurityTxt(undefined, today))).toEqual(['error: there is no security.txt']);
  });
});
