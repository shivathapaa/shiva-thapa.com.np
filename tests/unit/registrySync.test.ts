import { parseDocument } from 'yaml';
import { describe, expect, it } from 'vitest';
import {
  isLater,
  listingOf,
  lists,
  planLatest,
  planStars,
  RECOUNT_DAYS,
  repoOf,
  REVERIFY_DAYS,
  versionOf,
  yamlText,
} from '../../scripts/ci/registry-sync.ts';

describe('names and versions', () => {
  it('reads owner/name from a repository URL', () => {
    expect(repoOf('https://github.com/shivathapaa/Aalekh')).toBe('shivathapaa/Aalekh');
    expect(repoOf('https://github.com/shivathapaa/Nepali-Date-Picker-SPM.git')).toBe(
      'shivathapaa/Nepali-Date-Picker-SPM',
    );
    expect(() => repoOf('https://gitlab.com/a/b')).toThrow(/not a GitHub repository/);
  });

  it('orders versions by number, not by text', () => {
    expect(versionOf('v0.8.0')).toBe('0.8.0');
    expect(isLater('0.8.0', '0.7.0')).toBe(true);
    expect(isLater('2.10.0', '2.9.1')).toBe(true);
    expect(isLater('3.3.0', '3.3.0')).toBe(false);
    expect(isLater('3.2.9', '3.3.0')).toBe(false);
    expect(isLater('3.3', '3.3.0')).toBe(false);
  });
});

describe('listingOf and lists', () => {
  it('finds each registry’s list of versions', () => {
    expect(
      listingOf({
        type: 'maven-central',
        coordinates: 'io.github.a:logger',
        configuration: 'implementation',
      }).url,
    ).toBe('https://repo1.maven.org/maven2/io/github/a/logger/maven-metadata.xml');
    expect(listingOf({ type: 'gradle-plugin-portal', pluginId: 'io.github.a.aalekh' }).url).toBe(
      'https://plugins.gradle.org/m2/io/github/a/aalekh/io.github.a.aalekh.gradle.plugin/maven-metadata.xml',
    );
    expect(listingOf({ type: 'npm', package: '@scope/core' }).url).toBe(
      'https://registry.npmjs.org/@scope%2Fcore',
    );
    expect(listingOf({ type: 'pypi', project: 'utils' }).url).toBe(
      'https://pypi.org/pypi/utils/json',
    );
    expect(listingOf({ type: 'pub-dev', package: 'picker' }).url).toBe(
      'https://pub.dev/api/packages/picker',
    );
    expect(
      listingOf({ type: 'spm', repository: 'https://github.com/a/SPM.git', product: 'p' }),
    ).toEqual({ url: 'https://api.github.com/repos/a/SPM/git/ref/tags/', kind: 'tags' });
  });

  it('reads whether a version is published', () => {
    const maven =
      '<metadata><versioning><versions><version>2.0.1</version></versions></versioning></metadata>';
    expect(lists('maven', maven, '2.0.1')).toBe(true);
    expect(lists('maven', maven, '2.0.10')).toBe(false);
    expect(lists('npm', '{"versions":{"3.3.0":{}}}', '3.3.0')).toBe(true);
    expect(lists('npm', '{"versions":{"3.3.0":{}}}', '3.4.0')).toBe(false);
    // A PyPI release without files is not installable.
    expect(lists('pypi', '{"releases":{"3.1.0":[{}],"3.2.0":[]}}', '3.1.0')).toBe(true);
    expect(lists('pypi', '{"releases":{"3.1.0":[{}],"3.2.0":[]}}', '3.2.0')).toBe(false);
    expect(lists('pub', '{"versions":[{"version":"3.3.0"}]}', '3.3.0')).toBe(true);
    expect(lists('tags', '{"ref":"refs/tags/3.3.0"}', '3.3.0')).toBe(true);
    expect(lists('tags', '{"ref":"refs/tags/v3.3.0"}', '3.3.0')).toBe(true);
    expect(lists('tags', '{"ref":"refs/tags/3.3.0-rc1"}', '3.3.0')).toBe(false);
  });
});

describe('planLatest', () => {
  const current = { version: '0.7.0', releasedOn: '2026-09-02', verifiedOn: '2026-12-04' };
  const release = { version: '0.8.0', publishedOn: '2026-12-20' };

  it('takes a newer release once every channel has it', () => {
    expect(planLatest('Aalekh', current, release, [], '2026-12-21')).toEqual({
      next: { version: '0.8.0', releasedOn: '2026-12-20', verifiedOn: '2026-12-21' },
      note: 'Aalekh 0.7.0 → 0.8.0, released 2026-12-20, on every channel',
    });
  });

  it('keeps the old version while a channel lacks the new one', () => {
    const plan = planLatest('Aalekh', current, release, ['maven-central a:b'], '2026-12-21');
    expect(plan.next).toBe(current);
    expect(plan.note).toBe(
      'Aalekh 0.8.0 is released but not yet on maven-central a:b: keeping 0.7.0',
    );
  });

  it('re-checks an unchanged version only when the last check is getting old', () => {
    expect(
      planLatest(
        'Aalekh',
        current,
        { version: '0.7.0', publishedOn: '2026-09-02' },
        [],
        '2026-12-10',
      ),
    ).toEqual({ next: current });
    const later = new Date(Date.parse('2026-12-04') + REVERIFY_DAYS * 86_400_000)
      .toISOString()
      .slice(0, 10);
    expect(
      planLatest('Aalekh', current, { version: '0.7.0', publishedOn: '2026-09-02' }, [], later).next
        .verifiedOn,
    ).toBe(later);
  });
});

describe('planStars', () => {
  const current = { value: 60, asOf: '2026-12-04' };

  it('takes a new count at once, and re-counts the same one when it is getting old', () => {
    expect(planStars('Stars', current, 61, '2026-12-05')).toEqual({
      next: { value: 61, asOf: '2026-12-05' },
      note: 'Stars: 60 → 61',
    });
    expect(planStars('Stars', current, 60, '2026-12-10')).toEqual({ next: current });
    const later = new Date(Date.parse('2026-12-04') + RECOUNT_DAYS * 86_400_000)
      .toISOString()
      .slice(0, 10);
    expect(planStars('Stars', current, 60, later)).toEqual({
      next: { value: 60, asOf: later },
      note: 'Stars: still 60',
    });
  });
});

describe('yamlText', () => {
  it('keeps comments and long lines as written', () => {
    const text = `# Checked against the registries.\nname: A\nnote: ${'word '.repeat(30).trim()}\nlatest:\n  version: 1.0.0 # tag\n`;
    const document = parseDocument(text);
    expect(yamlText(document)).toBe(text);
    document.setIn(['latest', 'version'], '1.10');
    expect(yamlText(document)).toContain("version: '1.10' # tag");
  });
});
