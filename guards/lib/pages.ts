import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Page } from '../types.ts';

/** Maps a dist-relative HTML file to the URL path it is served at. */
export function routeOf(file: string): string {
  const stem = file.replace(/\.html$/, '');
  const route = stem === 'index' ? '' : stem.replace(/\/index$/, '');
  return `/${route}`;
}

/** Reads every HTML page under `distDir`, sorted by path. */
export async function loadPages(distDir: string): Promise<Page[]> {
  const entries = await readdir(distDir, { recursive: true, withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.html'))
    .map((entry) =>
      path.relative(distDir, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'),
    )
    .sort();
  return Promise.all(
    files.map(async (file) => ({
      file,
      route: routeOf(file),
      html: await readFile(path.join(distDir, file), 'utf8'),
    })),
  );
}
