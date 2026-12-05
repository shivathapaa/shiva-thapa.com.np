import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { normalisePhrase, phraseMatcher, splitLines, wordRuns } from '../../guards/lib/denylist.ts';

const script = path.resolve(import.meta.dirname, '../../scripts/local/privacy-scan.ts');

/** Whether the pre-commit scan finds `phrase` in `text`. */
const finds = (phrase: string, text: string) => {
  const pattern = phraseMatcher(phrase);
  return pattern !== undefined && text.normalize('NFKC').search(pattern) !== -1;
};

describe('splitLines', () => {
  it('splits at every kind of line break', () => {
    expect(splitLines('a\nb\r\nc\rd\u2028e\u2029f')).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
  });
});

describe('phraseMatcher', () => {
  it.each([
    ['Acme Corp.', 'Thanks to ACME-corp for the data.', true],
    ['Acme Corp', 'acme_corp = load()', true],
    ['Acme Corp', 'ＡＣＭＥ Corp', true],
    ['Acme Corp', 'Acmeco Corp', false],
    ['Acme Corp', 'Acme Corporation', false],
    ['Quorbel', "Quorbel's catalogue", true],
    ['api.example.com', 'GET https://API.example.com/v1', true],
    ['api.example.com', 'api.example.community', false],
    ['शिव थापा', 'नमस्ते, शिव थापा!', true],
  ])('%s in %j is %s, as the digest check decides', (phrase, text, expected) => {
    expect(finds(phrase, text)).toBe(expected);
    expect(wordRuns(text).has(normalisePhrase(phrase))).toBe(expected);
  });

  it('finds a name wrapped across lines and comment markers', () => {
    expect(finds('Orrin Vasquel', 'thanks to Orrin\n// Vasquel for')).toBe(true);
  });

  it('has nothing to find in a phrase without letters or digits', () => {
    expect(phraseMatcher(' -- ')).toBeUndefined();
  });
});

describe('privacy-scan, run on staged files', () => {
  const scratch = mkdtempSync(path.join(tmpdir(), 'privacy-scan-'));
  afterAll(() => rmSync(scratch, { recursive: true, force: true }));
  const list = path.join(scratch, 'denylist.txt');
  writeFileSync(list, '# private\nOrrin Vasquel\napi.halberd.example\n');
  const environment = { PATH: process.env['PATH'] ?? '', HOME: scratch };

  /** Stages `files` in a new repository and scans them there, as the pre-commit hook does. */
  const scan = (files: Record<string, string>) => {
    const repository = mkdtempSync(path.join(scratch, 'repository-'));
    execFileSync('git', ['init', '-q', '-b', 'main', repository], { env: environment });
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(repository, name)), { recursive: true });
      writeFileSync(path.join(repository, name), text);
    }
    execFileSync('git', ['-C', repository, 'add', '.'], { env: environment });
    return spawnSync(process.execPath, [script], {
      cwd: repository,
      encoding: 'utf8',
      env: { ...environment, SHIVA_SITE_DENYLIST: list },
    });
  };

  it('passes clean files', () => {
    const result = scan({ 'notes.md': 'Orrin wrote a vase, quel surprise.\n' });
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('privacy-scan: 1 file clean\n');
  });

  it('blocks a listed phrase however it is written, and masks it', () => {
    const result = scan({
      'notes.md': 'Thanks to Orrin\nvasquel for the review.\n',
      'src/api.ts': "const base = 'https://API.halberd.example/v1';\n",
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('notes.md:1: denylisted phrase "or…" (13 chars)');
    expect(result.stderr).toContain('src/api.ts:1: denylisted phrase "ap…" (19 chars)');
    expect(result.stderr.toLowerCase()).not.toMatch(/vasquel|halberd/);
  });

  it('masks a listed phrase in a path, and refuses secret file types', () => {
    const result = scan({ 'docs/orrin-vasquel/release.jks': 'not a real keystore\n' });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('docs/…/release.jks: this kind of file holds secrets');
    expect(result.stderr).toContain('docs/…/release.jks: the path contains denylisted phrase');
    expect(result.stderr.toLowerCase()).not.toContain('vasquel');
  });
});
