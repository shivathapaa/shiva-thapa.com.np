import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { pngSize } from '../../guards/src/seoCompleteness.ts';
import { cardOf, titleSize } from '../../src/og/card.ts';
import {
  icoFromPng,
  loadCardAssets,
  renderCard,
  renderIcon,
  type CardAssets,
} from '../../src/og/render.ts';
import { colorTokens } from '../../src/lib/tokens.ts';

const root = pathToFileURL(`${path.resolve(import.meta.dirname, '../..')}/`);

const page = (head: string, body: string) =>
  `<!doctype html><html><head>${head}</head><body>${body}</body></html>`;

const crumbs = (...names: string[]) =>
  `<script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: names.map((name, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name,
    })),
  })}</script>`;

describe('cardOf', () => {
  it('reads the heading, description, room and the crumbs between Home and the page', () => {
    const html = page(
      `<meta name="description" content="How it is made.">${crumbs('Home', 'Products', 'Nadira', 'How Nadira is built')}`,
      '<main data-room="nadira"><h1>\n  How Nadira\n  is built\n</h1></main>',
    );
    expect(cardOf(html)).toEqual({
      kicker: 'Products · Nadira',
      title: 'How Nadira is built',
      description: 'How it is made.',
      room: 'nadira',
    });
  });

  it('gives a top page no kicker and the house room', () => {
    const html = page('<meta name="description" content="Hello.">', '<main><h1>Home</h1></main>');
    expect(cardOf(html)).toMatchObject({ kicker: '', room: 'house' });
  });

  it('skips pages kept out of search results', () => {
    expect(cardOf(page('<meta name="robots" content="noindex">', '<h1>Specimen</h1>'))).toBe(
      undefined,
    );
  });

  it('refuses an indexed page without a heading or description', () => {
    expect(() => cardOf(page('', '<h1>Title</h1>'))).toThrow('no <h1> or description');
  });
});

describe('titleSize', () => {
  it('shrinks as titles grow', () => {
    expect(titleSize('Tallyo')).toBeGreaterThan(titleSize('Production Compose Multiplatform'));
    expect(titleSize('Production Compose Multiplatform')).toBeGreaterThan(
      titleSize('If I solve a problem twice, it becomes a library.'),
    );
  });
});

describe('rendering', () => {
  let assets: CardAssets;
  beforeAll(async () => {
    assets = await loadCardAssets(root);
  });

  it('draws a 1200 × 630 PNG card in each room', async () => {
    for (const room of ['house', 'nadira', 'tallyo'] as const) {
      const png = await renderCard(
        { kicker: 'Work', title: 'GeoKrishi Farm', description: 'A rebuild, shipped.', room },
        assets,
      );
      expect(pngSize(png)).toEqual({ width: 1200, height: 630 });
    }
  }, 30_000);

  it('takes its colors from the tokens, light scheme', async () => {
    const css = await readFile(new URL('src/styles/tokens.css', root), 'utf8');
    expect(assets.palettes.nadira.band).toBe(colorTokens(css, 'nadira', 'light').get('--accent'));
    expect(assets.palettes.tallyo.band).toMatch(/^linear-gradient\(/);
  });

  it('fails on a character no card font has, instead of drawing a blank', async () => {
    await expect(
      renderCard({ kicker: '', title: 'नेपाल', description: 'A title.', room: 'house' }, assets),
    ).rejects.toThrow('no glyph');
  }, 30_000);

  it('draws the icons: an opaque app icon and a .ico around a PNG', async () => {
    const favicon = await readFile(new URL('public/favicon.svg', root), 'utf8');
    const touch = renderIcon(favicon, 180, { background: '#f6f4ef', margin: 0.18 });
    expect(pngSize(touch)).toEqual({ width: 180, height: 180 });
    const png = renderIcon(favicon, 32);
    const ico = icoFromPng(png, 32);
    expect([...ico.subarray(0, 6)]).toEqual([0, 0, 1, 0, 1, 0]);
    expect(ico.readUInt32LE(14)).toBe(png.length);
    expect(ico.subarray(22).equals(png)).toBe(true);
  });

  it('keeps the favicon in the accent of each scheme', async () => {
    const favicon = await readFile(new URL('public/favicon.svg', root), 'utf8');
    const css = await readFile(new URL('src/styles/tokens.css', root), 'utf8');
    const [light, dark] = [...favicon.matchAll(/fill:(#[0-9a-f]{6})/g)].map((match) => match[1]);
    expect(light).toBe(colorTokens(css, 'house', 'light').get('--accent'));
    expect(dark).toBe(colorTokens(css, 'house', 'dark').get('--accent'));
  });
});
