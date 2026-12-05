import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  commitCountArgs,
  countIncludedProjects,
  report,
  sumMatchCounts,
} from '../../scripts/local/facts-refresh.ts';

const script = path.resolve(import.meta.dirname, '../../scripts/local/facts-refresh.ts');

describe('facts-refresh pieces', () => {
  it('counts commits on main, or on every branch, remote and tag but never the stash', () => {
    expect(commitCountArgs({ kind: 'commits', refs: 'main', byOwner: false }, [])).toEqual([
      'rev-list',
      '--count',
      '--no-merges',
      'main',
    ]);
    expect(
      commitCountArgs({ kind: 'commits', refs: 'all-refs', byOwner: true }, ['me', 'Me Too']),
    ).toEqual([
      'rev-list',
      '--count',
      '--no-merges',
      '--author=me',
      '--author=Me Too',
      '--branches',
      '--remotes',
      '--tags',
    ]);
    expect(() => commitCountArgs({ kind: 'commits', refs: 'main', byOwner: true }, [])).toThrow(
      'no identities',
    );
  });

  it('counts included projects, not included builds or comments', () => {
    const settings = [
      'pluginManagement { includeBuild("build-logic") }',
      'include(":app")',
      'include(":core:data", ":core:domain")',
      '// include(":old")',
      '/* include(":older") */',
      'include(',
      '    ":feature:player",',
      ')',
    ].join('\n');
    expect(countIncludedProjects(settings)).toBe(4);
  });

  it('adds up the matches git grep counts per file', () => {
    expect(sumMatchCounts('HEAD:a/A.kt:3\nHEAD:b:c/B.kt:12\n')).toBe(15);
    expect(sumMatchCounts('')).toBe(0);
  });

  it('reports ids and numbers only, changes first', () => {
    expect(
      report(
        [
          { fact: 'same', recorded: { value: 5, asOf: '2026-12-01' }, measured: 5 },
          { fact: 'moved', recorded: { value: 5, asOf: '2026-12-01' }, measured: 7 },
          { fact: 'broken', measured: { problem: '"x" is not in repos.json' } },
        ],
        ['by-hand'],
      ).split('\n'),
    ).toEqual([
      '  moved    5 → 7  (recorded 2026-12-01)',
      '  same     5 unchanged',
      '  broken   "x" is not in repos.json',
      '  by-hand  no recipe: check by hand',
    ]);
  });
});

describe('facts-refresh, run', () => {
  const scratch = mkdtempSync(path.join(tmpdir(), 'facts-refresh-'));
  afterAll(() => rmSync(scratch, { recursive: true, force: true }));

  const run = (environment: Record<string, string>) =>
    spawnSync(process.execPath, [script], {
      encoding: 'utf8',
      env: { PATH: process.env['PATH'] ?? '', HOME: scratch, ...environment },
    });

  it('refuses to run in CI', () => {
    const result = run({ CI: 'true' });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('never in CI');
  });

  it('measures a mapped clone and prints no path or author', () => {
    const clone = path.join(scratch, 'nadira-clone');
    const git = (...args: string[]) =>
      execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-C', clone, ...args], {
        env: {
          PATH: process.env['PATH'] ?? '',
          GIT_AUTHOR_NAME: 'Owner',
          GIT_AUTHOR_EMAIL: 'owner@example.org',
          GIT_COMMITTER_NAME: 'Owner',
          GIT_COMMITTER_EMAIL: 'owner@example.org',
        },
      });
    execFileSync('git', ['init', '-q', '-b', 'main', clone]);
    writeFileSync(path.join(clone, 'settings.gradle.kts'), 'include(":app", ":core")\n');
    writeFileSync(
      path.join(clone, 'PlayerTest.kt'),
      '@Test\nfun plays() {}\n\n    @Test fun pauses() {}\n// @Test in a comment\n@TestOnly\n',
    );
    git('add', '.');
    git('commit', '-q', '-m', 'one');
    git('commit', '-q', '--allow-empty', '-m', 'two');
    const config = path.join(scratch, 'repos.json');
    writeFileSync(
      config,
      JSON.stringify({ repositories: { nadira: clone }, identities: ['Owner'] }),
    );

    const result = run({ SHIVA_SITE_REPOS: config });
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/nadira-commits\s+\d+ → 2 /);
    expect(result.stdout).toMatch(/nadira-gradle-modules\s+\d+ → 2 /);
    expect(result.stdout).toMatch(/nadira-tests\s+\d+ → 2 /);
    expect(result.stdout).toMatch(/tallyo-commits\s+"tallyo" is not in repos\.json/);
    expect(result.stdout).not.toContain(scratch);
    expect(result.stdout).not.toContain('Owner');
  });
});
