// Re-measures the facts that come from my private repositories and prints how they
// moved. Local only: it refuses to run in CI. It runs read-only git commands that count
// (git rev-list --count, git ls-files, git grep -c, git show of settings.gradle.kts), prints fact
// ids and numbers only, never a path or an author, and writes nothing: new values and their asOf
// dates are copied into src/content/facts.yaml by hand.
//
// Usage: node scripts/local/facts-refresh.ts
//
// Config, outside the repository: ~/.config/shiva-site/repos.json, or the file named by
// SHIVA_SITE_REPOS:
//   { "repositories": { "<alias>": "<absolute path to a clone>" },
//     "identities": ["<an author name or email pattern of mine>"] }

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { loadContent } from '../../guards/lib/content.ts';

export type Measure =
  /** Non-merge commits on `main`, or on every branch, remote branch and tag (never the stash). */
  | { readonly kind: 'commits'; readonly refs: 'main' | 'all-refs'; readonly byOwner: boolean }
  /** Projects included by the root settings.gradle.kts at HEAD. */
  | { readonly kind: 'gradle-modules' }
  /** Files tracked at HEAD that match a git pathspec. */
  | { readonly kind: 'tracked-files'; readonly pathspec: string }
  /** Lines at HEAD that match an extended regular expression, in files matching a pathspec. */
  | { readonly kind: 'matching-lines'; readonly pattern: string; readonly pathspec: string };

export interface Recipe {
  /** The repository alias in repos.json. */
  readonly repository: string;
  readonly measure: Measure;
}

/** kotlin.test and JUnit both mark a test function with @Test on a line of its own. */
const KOTLIN_TEST_FUNCTIONS: Measure = {
  kind: 'matching-lines',
  pattern: '^[[:space:]]*@Test([[:space:](]|$)',
  pathspec: '*.kt',
};

/** How each fact from a private repository is counted. Facts not listed are checked by hand. */
export const RECIPES: Readonly<Record<string, Recipe>> = {
  'nadira-commits': {
    repository: 'nadira',
    measure: { kind: 'commits', refs: 'main', byOwner: false },
  },
  'nadira-gradle-modules': { repository: 'nadira', measure: { kind: 'gradle-modules' } },
  'nadira-screenshot-goldens': {
    repository: 'nadira',
    // Roborazzi's default output folder, in whichever module holds the screenshot tests.
    measure: { kind: 'tracked-files', pathspec: ':(glob)**/src/test/screenshots/**/*.png' },
  },
  'nadira-tests': { repository: 'nadira', measure: KOTLIN_TEST_FUNCTIONS },
  'tallyo-commits': {
    repository: 'tallyo',
    measure: { kind: 'commits', refs: 'main', byOwner: true },
  },
  'tallyo-gradle-modules': { repository: 'tallyo', measure: { kind: 'gradle-modules' } },
  'tallyo-tests': { repository: 'tallyo', measure: KOTLIN_TEST_FUNCTIONS },
  'geokrishi-farm-7-commits-by-owner': {
    repository: 'geokrishi-farm-7',
    measure: { kind: 'commits', refs: 'all-refs', byOwner: true },
  },
  'geokrishi-farm-7-commits': {
    repository: 'geokrishi-farm-7',
    measure: { kind: 'commits', refs: 'all-refs', byOwner: false },
  },
  'geokrishi-global-commits-by-owner': {
    repository: 'geokrishi-global',
    measure: { kind: 'commits', refs: 'all-refs', byOwner: true },
  },
  'geokrishi-global-commits': {
    repository: 'geokrishi-global',
    measure: { kind: 'commits', refs: 'all-refs', byOwner: false },
  },
};

/** The git arguments that count commits. Several --author patterns match any of them. */
export function commitCountArgs(
  measure: Extract<Measure, { kind: 'commits' }>,
  identities: readonly string[],
): string[] {
  const refs = measure.refs === 'main' ? ['main'] : ['--branches', '--remotes', '--tags'];
  const authors = measure.byOwner ? identities.map((identity) => `--author=${identity}`) : [];
  if (measure.byOwner && authors.length === 0) {
    throw new Error('repos.json lists no identities to count my commits by');
  }
  return ['rev-list', '--count', '--no-merges', ...authors, ...refs];
}

/** Counts the projects a settings.gradle.kts includes: every ":path" in an include(...) call. */
export function countIncludedProjects(settings: string): number {
  const withoutComments = settings.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  let count = 0;
  for (const [, args = ''] of withoutComments.matchAll(/\binclude\s*\(([^)]*)\)/g)) {
    count += [...args.matchAll(/"(:[^"]+)"/g)].length;
  }
  return count;
}

/** The total of `git grep -c` output: one `<tree>:<path>:<count>` line per file. */
export function sumMatchCounts(output: string): number {
  return output
    .split('\n')
    .filter((line) => line !== '')
    .reduce((total, line) => total + Number(line.slice(line.lastIndexOf(':') + 1)), 0);
}

export interface Row {
  readonly fact: string;
  /** The committed value and its as-of date; absent for a fact not in facts.yaml. */
  readonly recorded?: { readonly value: number; readonly asOf: string };
  /** The new count, or why there is none. */
  readonly measured: number | { readonly problem: string };
}

/** The report: one line per fact, changed values first. Ids and numbers only. */
export function report(rows: readonly Row[], manual: readonly string[]): string {
  const width = Math.max(...rows.map((row) => row.fact.length), ...manual.map((id) => id.length));
  const line = (row: Row) => {
    const name = row.fact.padEnd(width);
    if (typeof row.measured !== 'number') return `  ${name}  ${row.measured.problem}`;
    if (!row.recorded) return `  ${name}  ${row.measured} (not in facts.yaml)`;
    if (row.recorded.value === row.measured) return `  ${name}  ${row.measured} unchanged`;
    return `  ${name}  ${row.recorded.value} → ${row.measured}  (recorded ${row.recorded.asOf})`;
  };
  const changed = rows.filter(
    (row) => typeof row.measured === 'number' && row.recorded?.value !== row.measured,
  );
  const rest = rows.filter((row) => !changed.includes(row));
  return [
    ...changed.map(line),
    ...rest.map(line),
    ...manual.map((id) => `  ${id.padEnd(width)}  no recipe: check by hand`),
  ].join('\n');
}

interface Config {
  readonly repositories: Readonly<Record<string, string>>;
  readonly identities: readonly string[];
}

function readConfig(): Config {
  const file =
    process.env['SHIVA_SITE_REPOS'] ?? path.join(homedir(), '.config', 'shiva-site', 'repos.json');
  if (!existsSync(file)) {
    throw new Error('no repository map: create ~/.config/shiva-site/repos.json (see this file)');
  }
  const config = JSON.parse(readFileSync(file, 'utf8')) as Partial<Config>;
  return { repositories: config.repositories ?? {}, identities: config.identities ?? [] };
}

/**
 * Runs git in a clone and returns stdout; a failure names the alias only, never the path. git grep
 * exits 1 when nothing matches, which is an empty answer, not a failure.
 */
function git(alias: string, directory: string, args: readonly string[]): string {
  try {
    return execFileSync('git', ['-C', directory, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch (error) {
    if (args[0] === 'grep' && (error as { status?: number }).status === 1) return '';
    throw new Error(`git ${args[0] ?? ''} failed in "${alias}"`);
  }
}

function measure(recipe: Recipe, config: Config): number {
  const directory = config.repositories[recipe.repository];
  if (directory === undefined) throw new Error(`"${recipe.repository}" is not in repos.json`);
  const { measure: what } = recipe;
  switch (what.kind) {
    case 'commits':
      return Number(git(recipe.repository, directory, commitCountArgs(what, config.identities)));
    case 'gradle-modules':
      return countIncludedProjects(
        git(recipe.repository, directory, ['show', 'HEAD:settings.gradle.kts']),
      );
    case 'tracked-files': {
      const files = git(recipe.repository, directory, ['ls-files', '--', what.pathspec]);
      return files === '' ? 0 : files.split('\n').length;
    }
    case 'matching-lines':
      return sumMatchCounts(
        git(recipe.repository, directory, [
          'grep',
          '-c',
          '-E',
          '-e',
          what.pattern,
          'HEAD',
          '--',
          what.pathspec,
        ]),
      );
  }
}

function main(): void {
  if (process.env['CI']) {
    console.error('facts-refresh runs locally only, never in CI.');
    process.exit(1);
  }
  const config = readConfig();
  const facts = loadContent(path.resolve(import.meta.dirname, '../..')).facts;

  const rows: Row[] = Object.entries(RECIPES).map(([id, recipe]) => {
    const fact = facts.get(id);
    const recorded =
      fact?.status === 'verified' ? { value: fact.value, asOf: fact.asOf } : undefined;
    let measured: Row['measured'];
    try {
      measured = measure(recipe, config);
    } catch (error) {
      measured = { problem: (error as Error).message };
    }
    return { fact: id, ...(recorded ? { recorded } : {}), measured };
  });
  const manual = [...facts.entries()]
    .filter(([, fact]) => fact.status === 'verified' && fact.source.type === 'private-repo')
    .map(([id]) => id)
    .filter((id) => !(id in RECIPES));

  console.log(`> facts-refresh ${new Date().toISOString().slice(0, 10)}`);
  console.log(report(rows, manual));
}

if (import.meta.main) main();
