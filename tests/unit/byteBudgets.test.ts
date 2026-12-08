import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { BUDGETS, checkBudgets, pageWeights, type Reader } from '../../guards/src/byteBudgets.ts';
import { messages, page } from './guardFixtures.ts';

/** `bytes` of text that gzip can barely shrink, the same on every run. */
function noise(bytes: number, seed = 'seed'): string {
  let text = '';
  for (let counter = 0; text.length < bytes; counter += 1) {
    text += createHash('sha256').update(`${seed}${counter}`).digest('base64');
  }
  return text.slice(0, bytes);
}

const reader =
  (files: Record<string, string | Buffer>): Reader =>
  (urlPath) => {
    const data = files[urlPath];
    return data === undefined ? undefined : Buffer.from(data);
  };

const check = (body: string, head: string, files: Record<string, string | Buffer> = {}) => {
  const built = page(body, '/writing', head);
  return messages(checkBudgets(built, pageWeights(built, reader(files))));
};

describe('pageWeights', () => {
  it('counts inline scripts, script files and the modules they import, not data blocks', () => {
    const built = page(
      '<script type="module" src="/_astro/a.js"></script>',
      '/writing',
      `<script>boot()</script><script type="speculationrules">${noise(9000)}</script>
       <script type="application/ld+json">${noise(9000)}</script>`,
    );
    const files = {
      '/_astro/a.js': 'import{b}from"./b.js";await o(()=>import(`./c.js`),[]);b()',
      '/_astro/b.js': 'export const b=()=>1',
      '/_astro/c.js': 'export default 2',
    };
    const weights = pageWeights(built, reader(files));
    expect(weights.script).toBeGreaterThan(60);
    expect(weights.script).toBeLessThan(250);
    expect(weights.missing).toEqual([]);
    // c.js waits for a request: measured apart, and not part of the first visit.
    expect(weights.onRequest.map(({ module }) => module)).toEqual(['/_astro/c.js']);
  });

  it('measures each module loaded on request apart, without what the page already loaded', () => {
    const built = page(
      '<button type="button">Load</button>',
      '/writing',
      '<script type="module">import{s}from"/_astro/shared.js";document.querySelector("button").onclick=()=>import("/_astro/demo.js")</script>',
    );
    const files = {
      '/_astro/shared.js': `export const s=1;/*${noise(3000, 'shared')}*/`,
      '/_astro/demo.js': `import{s}from"./shared.js";import"./lit.js";export default s`,
      '/_astro/lit.js': `/*${noise(6000, 'lit')}*/`,
    };
    const weights = pageWeights(built, reader(files));
    const [demo] = weights.onRequest;
    expect(demo?.module).toBe('/_astro/demo.js');
    // demo.js and lit.js; shared.js came with the page.
    expect(demo?.bytes).toBeGreaterThan(4000);
    expect(demo?.bytes).toBeLessThan(5500);
    expect(weights.firstVisit).toBeLessThan(weights.html + 2700);
  });

  it('adds linked and inline CSS, preloads, and every declared font to the first visit', () => {
    const built = page(
      '<img src="/og/a.png" alt="">',
      '/writing',
      `<link rel="stylesheet" href="/_astro/a.css"><style>@font-face{font-family:A;src:url("/_astro/fonts/a.woff2") format("woff2")}</style>
       <link rel="preload" as="font" href="/_astro/fonts/b.woff2" crossorigin><link rel="icon" href="/favicon.svg">`,
    );
    const files = {
      '/_astro/a.css': 'p{color:red}',
      '/_astro/fonts/a.woff2': Buffer.alloc(1000),
      '/_astro/fonts/b.woff2': Buffer.alloc(2000),
      '/og/a.png': Buffer.alloc(3000),
      '/favicon.svg': '<svg/>',
    };
    const weights = pageWeights(built, reader(files));
    expect(weights.preloadedFonts).toBe(2000);
    expect(weights.css).toBeGreaterThan(0);
    // The fonts and the image as they are; the text compressed.
    expect(weights.firstVisit).toBeGreaterThan(6000);
    expect(weights.firstVisit).toBeLessThan(6000 + weights.html + weights.css + 100);
  });

  it('counts a <picture> once, at the heaviest candidate of its first source', () => {
    const built = page(
      `<picture>
         <source type="image/avif" srcset="/_astro/a.360.avif 360w, /_astro/a.540.avif 540w">
         <source type="image/webp" srcset="/_astro/a.360.webp 360w, /_astro/a.540.webp 540w">
         <img src="/_astro/a.360.webp" srcset="/_astro/a.360.webp 360w, /_astro/a.540.webp 540w" alt="">
       </picture>`,
    );
    const files = {
      '/_astro/a.360.avif': Buffer.alloc(1000),
      '/_astro/a.540.avif': Buffer.alloc(4000),
      '/_astro/a.360.webp': Buffer.alloc(2000),
      '/_astro/a.540.webp': Buffer.alloc(8000),
    };
    const weights = pageWeights(built, reader(files));
    // The 540w AVIF, not the WebP fallback and not the sum of every size.
    expect(weights.firstVisit - weights.html).toBe(4000);
    expect(weights.missing).toEqual([]);
  });

  it('counts an <img> at the heaviest of its srcset and src', () => {
    const built = page(
      '<img src="/_astro/b.360.webp" srcset="/_astro/b.360.webp 1x, /_astro/b.720.webp 2x" alt="">',
    );
    const files = {
      '/_astro/b.360.webp': Buffer.alloc(1500),
      '/_astro/b.720.webp': Buffer.alloc(5000),
    };
    const weights = pageWeights(built, reader(files));
    expect(weights.firstVisit - weights.html).toBe(5000);
  });

  it('reports a responsive candidate the build does not have', () => {
    const built = page(
      '<img src="/_astro/c.webp" srcset="/_astro/c.webp 1x, /_astro/gone.webp 2x" alt="">',
    );
    const weights = pageWeights(built, reader({ '/_astro/c.webp': Buffer.alloc(100) }));
    expect(weights.missing).toEqual(['/_astro/gone.webp']);
  });

  it('reports a same-origin file the build does not have, and ignores other origins', () => {
    const built = page(
      '<script src="/_astro/gone.js"></script><img src="https://img.example/a.png" alt="">',
    );
    expect(pageWeights(built, reader({})).missing).toEqual(['/_astro/gone.js']);
  });
});

describe('checkBudgets', () => {
  it('passes a light page', () => {
    expect(check('<p>Hello</p>', '<script>boot()</script>')).toEqual([]);
  });

  it('holds a prose page to 5 KB of JavaScript, a page with an interactive figure to 25 KB', () => {
    const script = `<script>${noise(9000)}</script>`;
    expect(check('<p>Prose</p>', script)).toEqual([
      expect.stringMatching(/^own JavaScript \(prose page\): \d+\.\d KB, over the 5\.0 KB budget$/),
    ]);
    expect(check('<div data-module-graph></div>', script)).toEqual([]);
    expect(check('<div data-module-graph></div>', `<script>${noise(40_000)}</script>`)).toEqual([
      expect.stringMatching(/interactive figure page\): .* over the 25\.0 KB budget$/),
    ]);
  });

  it('holds CSS, HTML, preloaded fonts and the first visit to theirs', () => {
    expect(check(`<p>${noise(80_000)}</p>`, '')).toEqual([
      expect.stringMatching(/^HTML: .* over the 50\.0 KB budget$/),
    ]);
    expect(check('', `<style>${noise(30_000)}</style>`)).toEqual([
      expect.stringMatching(/^CSS: .* over the 20\.0 KB budget$/),
    ]);
    const fonts = {
      '/f.woff2': Buffer.alloc(BUDGETS.preloadedFonts + 1),
      '/g.woff2': Buffer.alloc(BUDGETS.firstVisit),
    };
    expect(
      check(
        '',
        '<link rel="preload" as="font" href="/f.woff2"><style>@font-face{src:url(/g.woff2)}</style>',
        fonts,
      ),
    ).toEqual([
      expect.stringMatching(/^the preloaded fonts: .* over the 70\.0 KB budget$/),
      expect.stringMatching(/^a first visit: .* over the 300\.0 KB budget$/),
    ]);
  });

  it('holds a module loaded on request to 100 KB, apart from the page', () => {
    const page_ =
      '<script type="module">addEventListener("click",()=>import("/_astro/demo.js"))</script>';
    expect(check('<p>Demo</p>', page_, { '/_astro/demo.js': noise(90_000) })).toEqual([]);
    expect(check('<p>Demo</p>', page_, { '/_astro/demo.js': noise(150_000) })).toEqual([
      expect.stringMatching(
        /^\/_astro\/demo\.js, loaded on request: .* over the 100\.0 KB budget$/,
      ),
    ]);
  });

  it('holds the page to the download size a button states', () => {
    const page_ =
      '<script type="module">addEventListener("click",()=>import(`/_astro/demo.js`))</script>';
    const demo = { '/_astro/demo.js': noise(30_000) };
    expect(check('<button type="button" data-download-kb="30">Load</button>', page_, demo)).toEqual(
      [],
    );
    expect(check('<button type="button" data-download-kb="10">Load</button>', page_, demo)).toEqual(
      [
        expect.stringMatching(
          /^a button says its download is under 10 KB, but the page loads .* KB on request$/,
        ),
      ],
    );
  });

  it('fails a page that refers to a file the build lacks', () => {
    expect(check('', '<link rel="stylesheet" href="/_astro/gone.css">')).toEqual([
      'refers to /_astro/gone.css, which the build does not have',
    ]);
  });
});
