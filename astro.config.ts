import { defineConfig, fontProviders } from 'astro/config';
import mdx from '@astrojs/mdx';
import expressiveCode from 'astro-expressive-code';
import fontManifest from './src/assets/fonts/fonts.json' with { type: 'json' };
import { siteFiles } from './src/integrations/site-files.ts';
import { SITE_URL } from './src/lib/urls.ts';

type Subset = keyof typeof fontManifest.unicodeRanges;
type FontStyle = 'normal' | 'italic';

/**
 * The @font-face variants for some faces built by scripts/local/fonts/build.py. Read from its
 * manifest, so the unicode ranges declared here always match what is inside the files.
 */
function variants(faces: readonly string[], subset: Subset) {
  const unicodeRange = fontManifest.unicodeRanges[subset] as [string, ...string[]];
  const found = fontManifest.files
    .filter((entry) => faces.includes(entry.face) && entry.subset === subset)
    .map((entry) => ({
      src: [`./src/assets/fonts/${entry.file}`] as [string],
      weight: entry.weight,
      style: entry.style as FontStyle,
      unicodeRange,
    }));
  const [first, ...rest] = found;
  if (!first || found.length !== faces.length) {
    throw new Error(`fonts.json lacks a ${subset} file for one of: ${faces.join(', ')}`);
  }
  return [first, ...rest] as [typeof first, ...typeof rest];
}

const TEXT_FACES = ['literata-text-400', 'literata-text-400-italic', 'literata-text-600'];
const DISPLAY_FACES = ['literata-display-500'];

export default defineConfig({
  site: SITE_URL,
  // Static output only. The built files are served by an assets-only Cloudflare
  // Worker (wrangler.jsonc): no adapter and no server code.
  output: 'static',
  // `/about`, never `/about/`: Cloudflare's `drop-trailing-slash` handling
  // serves `about.html` at `/about`, which `build.format: 'file'` produces.
  trailingSlash: 'never',
  build: {
    format: 'file',
    // Component styles ship as files, never inline: the CSP allows each inline style by hash in
    // one header line, and per-page bundles would overflow it (src/lib/csp.ts). Files are cached
    // across pages, too.
    inlineStylesheets: 'never',
  },
  // Off: with it on, Astro drops a line-break space before an inline element that carries
  // scoped-style attributes (`sits behind\n<code>` renders as "behind" glued to the code).
  // Brotli on the wire makes the kept indentation nearly free. tests/e2e/design.spec.ts checks.
  compressHTML: false,
  // Expressive Code first: it styles the code blocks MDX renders. site-files runs after the
  // build: Open Graph cards, the sitemap and the app icons, made from the finished pages.
  integrations: [expressiveCode(), mdx(), siteFiles()],
  // Self-hosted static subsets (src/assets/fonts/README.md). Each Latin-extended family has no
  // fallbacks of its own: tokens.css lists it before the matching Latin family, and its
  // unicode-range means its files download only on a page that uses those characters.
  // A Latin family's fallbacks end in a generic family, from which Astro draws a face sized to
  // Times New Roman, Courier New or Arial. Linux has none of those, so each "Linux Fallback"
  // family (tokens.css) comes before the generic and does the same with their Liberation twins.
  fonts: [
    {
      provider: fontProviders.local(),
      name: 'Literata',
      cssVariable: '--font-literata',
      fallbacks: ['Literata Linux Fallback', 'serif'],
      options: { variants: variants(TEXT_FACES, 'latin') },
    },
    {
      provider: fontProviders.local(),
      name: 'Literata Ext',
      cssVariable: '--font-literata-ext',
      fallbacks: [],
      options: { variants: variants(TEXT_FACES, 'latin-ext') },
    },
    {
      provider: fontProviders.local(),
      name: 'Literata Display',
      cssVariable: '--font-literata-display',
      fallbacks: ['Literata Display Linux Fallback', 'serif'],
      options: { variants: variants(DISPLAY_FACES, 'latin') },
    },
    {
      provider: fontProviders.local(),
      name: 'Literata Display Ext',
      cssVariable: '--font-literata-display-ext',
      fallbacks: [],
      options: { variants: variants(DISPLAY_FACES, 'latin-ext') },
    },
    {
      provider: fontProviders.local(),
      name: 'JetBrains Mono',
      cssVariable: '--font-jetbrains-mono',
      fallbacks: ['JetBrains Mono Linux Fallback', 'monospace'],
      options: { variants: variants(['jetbrains-mono-400'], 'latin') },
    },
    {
      provider: fontProviders.local(),
      name: 'Anek Latin',
      cssVariable: '--font-anek-latin',
      fallbacks: ['Anek Latin Linux Fallback', 'sans-serif'],
      options: { variants: variants(['anek-latin-500'], 'latin') },
    },
  ],
});
