// Weekly in CI (.github/workflows/registry-sync.yml), or by hand: reads public registry data for
// the libraries the site lists and updates src/content/libraries/*.yaml and the GitHub star facts
// in src/content/facts.yaml. The workflow opens a pull request with what changed, to be
// reviewed like any other content.
//
// A new version is taken only once every channel the library lists has it, so no install line
// ever names a version a reader cannot get yet. Unchanged data is re-checked before the freshness
// guard would call it stale. Only public endpoints are read; GITHUB_TOKEN, when set, only raises
// the GitHub API's rate limit.
//
// Usage: node scripts/ci/registry-sync.ts [--today YYYY-MM-DD] [--summary <file>]

import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { parseDocument, type Document } from 'yaml';
import type { LibraryChannel } from '../../src/content/schemas.ts';

/** Re-check an unchanged version this often (freshness warns at 90 days). */
export const REVERIFY_DAYS = 30;
/** Re-count unchanged stars this often (their facts allow 30 days). */
export const RECOUNT_DAYS = 21;

const DAY_MS = 24 * 60 * 60 * 1000;

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

/** `owner/name` of a GitHub repository URL. */
export function repoOf(url: string): string {
  const match = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(url);
  if (!match?.[1]) throw new Error(`not a GitHub repository: ${url}`);
  return match[1];
}

/** "v1.2.0" → "1.2.0". */
export const versionOf = (tag: string) => tag.replace(/^v/, '');

/** Whether version `a` is later than `b`, comparing dot-separated numbers. */
export function isLater(a: string, b: string): boolean {
  const parts = (version: string) => version.split(/[.-]/).map((part) => Number.parseInt(part, 10));
  const [left, right] = [parts(a), parts(b)];
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const difference = (left[index] || 0) - (right[index] || 0);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

type Listing = 'maven' | 'npm' | 'pypi' | 'pub' | 'tags';

/** Where a channel lists its published versions, and how to read the list. */
export function listingOf(channel: LibraryChannel): {
  readonly url: string;
  readonly kind: Listing;
} {
  switch (channel.type) {
    case 'maven-central': {
      const [group = '', artifact = ''] = channel.coordinates.split(':');
      return {
        url: `https://repo1.maven.org/maven2/${group.replaceAll('.', '/')}/${artifact}/maven-metadata.xml`,
        kind: 'maven',
      };
    }
    case 'gradle-plugin-portal': {
      const id = channel.pluginId;
      return {
        url: `https://plugins.gradle.org/m2/${id.replaceAll('.', '/')}/${id}.gradle.plugin/maven-metadata.xml`,
        kind: 'maven',
      };
    }
    case 'npm':
      return {
        url: `https://registry.npmjs.org/${channel.package.replace('/', '%2F')}`,
        kind: 'npm',
      };
    case 'pypi':
      return { url: `https://pypi.org/pypi/${channel.project}/json`, kind: 'pypi' };
    case 'pub-dev':
      return { url: `https://pub.dev/api/packages/${channel.package}`, kind: 'pub' };
    case 'spm':
      // A version's tag, appended to this: one ref, or 404.
      return {
        url: `https://api.github.com/repos/${repoOf(channel.repository)}/git/ref/tags/`,
        kind: 'tags',
      };
  }
}

/** Whether a channel's listing (the body at its `listingOf` URL, plus the tag for `tags`)
 * includes `version`. */
export function lists(kind: Listing, body: string, version: string): boolean {
  if (kind === 'maven') return body.includes(`<version>${version}</version>`);
  const data = JSON.parse(body) as Record<string, unknown>;
  switch (kind) {
    case 'npm':
      return Object.hasOwn((data['versions'] as object | undefined) ?? {}, version);
    case 'pypi': {
      const files = ((data['releases'] as Record<string, unknown[]> | undefined) ?? {})[version];
      return Array.isArray(files) && files.length > 0;
    }
    case 'pub':
      return ((data['versions'] as { version?: string }[] | undefined) ?? []).some(
        (entry) => entry.version === version,
      );
    case 'tags':
      return [`refs/tags/${version}`, `refs/tags/v${version}`].includes(String(data['ref']));
  }
}

export interface Latest {
  readonly version: string;
  readonly releasedOn: string;
  readonly verifiedOn: string;
}

export interface Release {
  readonly version: string;
  readonly publishedOn: string;
}

/**
 * What a library's `latest` becomes: the newer release once no channel lacks it (`missing` lists
 * those that do), or the same version, re-checked when the last check is getting old.
 */
export function planLatest(
  name: string,
  current: Latest,
  release: Release,
  missing: readonly string[],
  today: string,
): { readonly next: Latest; readonly note?: string } {
  if (isLater(release.version, current.version)) {
    if (missing.length === 0) {
      return {
        next: { version: release.version, releasedOn: release.publishedOn, verifiedOn: today },
        note: `${name} ${current.version} → ${release.version}, released ${release.publishedOn}, on every channel`,
      };
    }
    return {
      next: current,
      note: `${name} ${release.version} is released but not yet on ${missing.join(', ')}: keeping ${current.version}`,
    };
  }
  if (daysBetween(current.verifiedOn, today) >= REVERIFY_DAYS) {
    return {
      next: { ...current, verifiedOn: today },
      note: `${name} ${current.version} is still the latest`,
    };
  }
  return { next: current };
}

export interface Count {
  readonly value: number;
  readonly asOf: string;
}

/** What a star fact becomes: the new count, or the same one re-counted when getting old. */
export function planStars(
  label: string,
  current: Count,
  stars: number,
  today: string,
): { readonly next: Count; readonly note?: string } {
  if (stars !== current.value) {
    return { next: { value: stars, asOf: today }, note: `${label}: ${current.value} → ${stars}` };
  }
  if (daysBetween(current.asOf, today) >= RECOUNT_DAYS) {
    return { next: { value: stars, asOf: today }, note: `${label}: still ${stars}` };
  }
  return { next: current };
}

/** The text of `document`, unfolded and in Prettier's quotes, like the hand-written files. */
export const yamlText = (document: Document) =>
  document.toString({ lineWidth: 0, singleQuote: true });

async function writeIfChanged(file: string, text: string): Promise<void> {
  if ((await readFile(file, 'utf8')) !== text) await writeFile(file, text);
}

async function get(url: string): Promise<{ readonly status: number; readonly body: string }> {
  const headers: Record<string, string> = { 'user-agent': 'shiva-thapa.com.np registry-sync' };
  const token = process.env['GITHUB_TOKEN'];
  if (token && url.startsWith('https://api.github.com/'))
    headers['authorization'] = `Bearer ${token}`;
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) });
  return { status: response.status, body: await response.text() };
}

async function getJson<T>(url: string): Promise<T> {
  const { status, body } = await get(url);
  if (status !== 200) throw new Error(`${url} answered ${status}`);
  return JSON.parse(body) as T;
}

/** The channels that do not list `version`, by a readable name. */
async function missingFrom(
  channels: readonly LibraryChannel[],
  version: string,
): Promise<string[]> {
  const missing: string[] = [];
  for (const channel of channels) {
    const { url, kind } = listingOf(channel);
    const listings = kind === 'tags' ? [`${url}${version}`, `${url}v${version}`] : [url];
    let found = false;
    for (const listing of listings) {
      const { status, body } = await get(listing);
      if (status === 200 && lists(kind, body, version)) found = true;
      if (found) break;
    }
    if (!found) missing.push(`${channel.type} ${url.replace(/^https:\/\//, '')}`);
  }
  return missing;
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { today: { type: 'string' }, summary: { type: 'string' } },
  });
  const today = values.today ?? new Date().toISOString().slice(0, 10);
  const root = path.resolve(import.meta.dirname, '..', '..');
  const librariesDir = path.join(root, 'src/content/libraries');
  const factsFile = path.join(root, 'src/content/facts.yaml');
  const facts = parseDocument(await readFile(factsFile, 'utf8'));
  const factEntries = Object.entries(facts.toJS() as Record<string, Record<string, unknown>>);
  const notes: string[] = [];

  for (const file of (await readdir(librariesDir))
    .filter((name) => name.endsWith('.yaml'))
    .sort()) {
    const filePath = path.join(librariesDir, file);
    const document = parseDocument(await readFile(filePath, 'utf8'));
    const library = document.toJS() as {
      name: string;
      repository: string;
      latest: Latest;
      channels: LibraryChannel[];
    };
    const repo = repoOf(library.repository);
    const release = await getJson<{ tag_name: string; published_at: string }>(
      `https://api.github.com/repos/${repo}/releases/latest`,
    );
    const candidate: Release = {
      version: versionOf(release.tag_name),
      publishedOn: release.published_at.slice(0, 10),
    };
    const missing = isLater(candidate.version, library.latest.version)
      ? await missingFrom(library.channels, candidate.version)
      : [];
    const latest = planLatest(library.name, library.latest, candidate, missing, today);
    if (latest.note) notes.push(latest.note);
    for (const [key, value] of Object.entries(latest.next)) document.setIn(['latest', key], value);
    await writeIfChanged(filePath, yamlText(document));

    const { stargazers_count: stars } = await getJson<{ stargazers_count: number }>(
      `https://api.github.com/repos/${repo}`,
    );
    for (const [id, fact] of factEntries) {
      const source = fact['source'] as { type?: string; url?: string; method?: string } | undefined;
      if (source?.type !== 'public-repo' || source.url !== library.repository) continue;
      if (!source.method?.includes('stargazers_count')) continue;
      const current = { value: Number(fact['value']), asOf: String(fact['asOf']) };
      const counted = planStars(String(fact['label']), current, stars, today);
      if (counted.note) notes.push(counted.note);
      facts.setIn([id, 'value'], counted.next.value);
      facts.setIn([id, 'asOf'], counted.next.asOf);
    }
  }
  await writeIfChanged(factsFile, yamlText(facts));

  const summary = [
    `Public registry data for the site's libraries, read on ${today}.`,
    '',
    ...(notes.length > 0 ? notes.map((note) => `- ${note}`) : ['- Nothing changed.']),
    '',
  ].join('\n');
  console.log(summary);
  if (values.summary) await writeFile(values.summary, summary);
}

if (import.meta.main) await main();
