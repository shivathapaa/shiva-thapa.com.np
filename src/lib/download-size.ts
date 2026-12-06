/**
 * What a module costs to load on request, measured as the site is built: bundled with everything
 * it imports, minified and gzip-compressed, like the file a browser fetches when a reader asks
 * for a demo. The button that loads it shows a bound taken from this, which byteBudgets checks
 * against the download the built page really makes.
 */
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';

/** The compressed bytes of `specifier` and its imports, resolved from `resolveDir`. */
export async function compressedSize(
  specifier: string,
  resolveDir = process.cwd(),
): Promise<number> {
  const result = await build({
    stdin: { contents: `import ${JSON.stringify(specifier)};`, resolveDir, loader: 'js' },
    bundle: true,
    minify: true,
    format: 'esm',
    target: 'es2022',
    write: false,
    logLevel: 'silent',
  });
  const [file] = result.outputFiles;
  if (!file || file.contents.length === 0) throw new Error(`${specifier} bundled to nothing`);
  return gzipSync(file.contents).length;
}

/**
 * A bound to show for `bytes`: the next ten kilobytes above it, as in "under 80 KB". The bundler
 * here and the site's own differ by a few kilobytes, so a bound, not a figure; byteBudgets checks
 * that what the built page loads on request stays under it.
 */
export const kilobytesBound = (bytes: number) => (Math.floor(bytes / 1024 / 10) + 1) * 10;
