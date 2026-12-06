/**
 * Writes the files that are made from the finished pages, once the build is done:
 *
 * - an Open Graph card for every page search engines may index, at /og/<route>.png, showing the
 *   page's own heading and description (src/og/);
 * - the sitemap and its index, listing those same pages by their canonical URLs;
 * - the app icon and favicon.ico, drawn from public/favicon.svg.
 *
 * Reading the built pages keeps one source for each title: nothing here repeats a page's words.
 * They exist only in `astro build` output, not in `astro dev`. seoCompleteness checks them.
 */
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';
import { parse } from 'node-html-parser';
import { cardOf } from '../og/card.ts';
import { icoFromPng, loadCardAssets, renderCard, renderIcon } from '../og/render.ts';
import { SITEMAP_INDEX_PATH, SITEMAP_PATH, sitemapIndexXml, sitemapXml } from '../lib/sitemap.ts';
import { ogImagePath, routeOf } from '../lib/urls.ts';

interface BuiltPage {
  readonly route: string;
  readonly html: string;
}

async function builtPages(dir: string): Promise<BuiltPage[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.html'))
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)))
    .sort();
  const pages = await Promise.all(
    files.map(async (file) => ({
      route: routeOf(`/${file.split(path.sep).join('/')}`),
      html: await readFile(path.join(dir, file), 'utf8'),
    })),
  );
  // By route, so the sitemap starts at Home and keeps sections together.
  return pages.sort((a, b) => a.route.localeCompare(b.route));
}

async function write(dir: string, urlPath: string, data: string | Buffer): Promise<void> {
  const file = path.join(dir, ...urlPath.split('/'));
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, data);
}

export function siteFiles(): AstroIntegration {
  let root: URL | undefined;
  return {
    name: 'site-files',
    hooks: {
      'astro:config:done': ({ config }) => {
        root = config.root;
      },
      'astro:build:done': async ({ dir, logger }) => {
        if (!root) throw new Error('site-files: the project root is unknown');
        const outDir = fileURLToPath(dir);
        const assets = await loadCardAssets(root);
        const canonicals: string[] = [];
        for (const page of await builtPages(outDir)) {
          const card = cardOf(page.html);
          if (!card) continue;
          await write(outDir, ogImagePath(page.route), await renderCard(card, assets));
          const canonical = parse(page.html)
            .querySelector('link[rel="canonical"]')
            ?.getAttribute('href');
          if (!canonical) throw new Error(`${page.route} is indexed but has no canonical URL`);
          canonicals.push(canonical);
        }
        await write(outDir, SITEMAP_PATH, sitemapXml(canonicals));
        await write(outDir, SITEMAP_INDEX_PATH, sitemapIndexXml());

        const favicon = await readFile(new URL('public/favicon.svg', root), 'utf8');
        const paper = assets.palettes.house.paper;
        await write(
          outDir,
          '/apple-touch-icon.png',
          renderIcon(favicon, 180, { background: paper, margin: 0.18 }),
        );
        await write(outDir, '/favicon.ico', icoFromPng(renderIcon(favicon, 32), 32));
        logger.info(`${canonicals.length} Open Graph cards, the sitemap and the app icons`);
      },
    },
  };
}
