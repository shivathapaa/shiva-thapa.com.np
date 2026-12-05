import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { digest } from '../../guards/lib/denylist.ts';
import { planAddition, planRebuild } from '../../scripts/local/denylist-add.ts';

const script = path.resolve(import.meta.dirname, '../../scripts/local/denylist-add.ts');
const empty = { algorithm: 'HMAC-SHA256', digests: [] } as const;

describe('planAddition', () => {
  it('adds each new phrase once, normalised, with sorted digests', () => {
    const plan = planAddition('Acme Corp\n  ACME corp. \n# a comment\nZeta Fund\n', 'p', empty, '');
    expect(plan.added).toEqual(['acme corp', 'zeta fund']);
    expect(plan.plaintext).toEqual(['Acme Corp', 'Zeta Fund']);
    expect(plan.denylist.digests).toEqual(
      [digest('p', 'acme corp'), digest('p', 'zeta fund')].sort(),
    );
    expect(plan.skipped).toEqual([{ line: 2, reason: 'already listed' }]);
  });

  it('skips phrases already in the plaintext list, too long or empty', () => {
    const plan = planAddition(
      'acme corp\none two three four five\n!!!\n',
      'p',
      empty,
      'Acme Corp # client\n',
    );
    expect(plan.added).toEqual([]);
    expect(plan.skipped).toEqual([
      { line: 1, reason: 'already listed' },
      { line: 2, reason: '5 words, more than 4: one phrase per line' },
      { line: 3, reason: 'no letters or digits' },
    ]);
  });
});

describe('planAddition, line breaks', () => {
  it('takes one phrase per line, whichever line break the editor saved', () => {
    const plan = planAddition(
      'Acme Corp\rZeta Fund\u2028Orbit Labs\r\nNova\u2029Kite Works\n',
      'p',
      empty,
      '',
    );
    expect(plan.added).toEqual(['acme corp', 'zeta fund', 'orbit labs', 'nova', 'kite works']);
    expect(plan.skipped).toEqual([]);
  });
});

describe('planRebuild', () => {
  it('hashes the whole list again under the given pepper, appending nothing', () => {
    const plan = planRebuild(
      '# private\nAcme Corp # client\nZeta Fund\nacme corp.\none two three four five\n',
      'new',
    );
    expect(plan.added).toEqual(['acme corp', 'zeta fund']);
    expect(plan.plaintext).toEqual([]);
    expect(plan.denylist.digests).toEqual(
      [digest('new', 'acme corp'), digest('new', 'zeta fund')].sort(),
    );
    expect(plan.skipped).toEqual([
      { line: 4, reason: 'already listed' },
      { line: 5, reason: '5 words, more than 4: one phrase per line' },
    ]);
  });
});

describe('denylist-add, run', () => {
  const scratch = mkdtempSync(path.join(tmpdir(), 'denylist-add-'));
  afterAll(() => rmSync(scratch, { recursive: true, force: true }));
  const list = path.join(scratch, 'denylist.txt');
  const digests = path.join(scratch, 'denylist.hmac.json');

  const files = { SHIVA_SITE_DENYLIST: list, SHIVA_SITE_DENYLIST_DIGESTS: digests };

  const run = (
    input: string,
    environment: Record<string, string>,
    options: readonly string[] = [],
  ) =>
    spawnSync(process.execPath, [script, ...options], {
      input,
      encoding: 'utf8',
      env: { PATH: process.env['PATH'] ?? '', HOME: scratch, ...environment },
    });

  it('refuses to run in CI', () => {
    expect(run('', { CI: '1' }).status).toBe(1);
  });

  it('appends the phrase and its digest, and prints counts only', () => {
    writeFileSync(list, '# private\n');
    writeFileSync(digests, JSON.stringify(empty));
    const result = run('Acme Field Programme\n', { DENYLIST_PEPPER: 'test-pepper', ...files });
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('> denylist-add: 1 added, 0 skipped\n');
    expect(readFileSync(list, 'utf8')).toBe('# private\nAcme Field Programme\n');
    expect(JSON.parse(readFileSync(digests, 'utf8'))).toEqual({
      algorithm: 'HMAC-SHA256',
      digests: [digest('test-pepper', 'acme field programme')],
    });
  });

  it('rebuilds every digest from the list under a new pepper, dropping stale ones', () => {
    writeFileSync(list, '# private\nAcme Field Programme\nZeta Fund\n');
    writeFileSync(
      digests,
      JSON.stringify({
        algorithm: 'HMAC-SHA256',
        digests: [digest('old', 'acme field programme'), digest('old', 'removed name')],
      }),
    );
    const result = run('', { DENYLIST_PEPPER: 'new', ...files }, ['--rebuild']);
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('> denylist-add --rebuild: 2 digests (was 2), 0 skipped\n');
    expect(readFileSync(list, 'utf8')).toBe('# private\nAcme Field Programme\nZeta Fund\n');
    expect(JSON.parse(readFileSync(digests, 'utf8'))).toEqual({
      algorithm: 'HMAC-SHA256',
      digests: [digest('new', 'acme field programme'), digest('new', 'zeta fund')].sort(),
    });
  });

  it('refuses to rebuild from a list with no phrases', () => {
    writeFileSync(list, '# private\n');
    const kept = JSON.stringify({ algorithm: 'HMAC-SHA256', digests: [digest('old', 'acme')] });
    writeFileSync(digests, kept);
    const result = run('', { DENYLIST_PEPPER: 'new', ...files }, ['--rebuild']);
    expect(result.status).toBe(1);
    expect(readFileSync(digests, 'utf8')).toBe(kept);
  });

  it('refuses any other argument without echoing it', () => {
    const result = run('', { DENYLIST_PEPPER: 'new', ...files }, ['Acme Field Programme']);
    expect(result.status).toBe(1);
    expect(result.stdout + result.stderr).not.toContain('Acme');
  });
});
