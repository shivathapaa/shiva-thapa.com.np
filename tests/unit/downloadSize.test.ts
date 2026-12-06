import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { compressedSize, kilobytesBound } from '../../src/lib/download-size.ts';

describe('compressedSize', () => {
  it('bundles a module with its imports, minified and compressed', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'download-size-'));
    await writeFile(
      path.join(dir, 'dep.js'),
      `export const words = ${JSON.stringify('word '.repeat(2000))};`,
    );
    await writeFile(
      path.join(dir, 'entry.js'),
      "import { words } from './dep.js'; console.log(words);",
    );
    const bytes = await compressedSize('./entry.js', dir);
    expect(bytes).toBeGreaterThan(30);
    // Ten thousand repeated characters compress to almost nothing.
    expect(bytes).toBeLessThan(400);
  });

  it('fails loudly on a module that is not there', async () => {
    await expect(compressedSize('./missing.js', tmpdir())).rejects.toThrow();
  });
});

describe('kilobytesBound', () => {
  it('is the next ten kilobytes strictly above the size', () => {
    expect(kilobytesBound(78 * 1024)).toBe(80);
    expect(kilobytesBound(80 * 1024)).toBe(90);
    expect(kilobytesBound(1)).toBe(10);
  });
});
