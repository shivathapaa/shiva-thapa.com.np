/**
 * Draws Open Graph cards (1200 × 630) and the site's icons as PNG, at build time: Satori lays the
 * card out and turns its text into paths, resvg rasterizes the SVG. On the card: the house's dark
 * figure plate (a product room's own paper on its pages), the heading in Archivo Expanded (Anek
 * Latin in Nadira's room), the description in Archivo, the name plate, and a rule in the accent
 * above the byline.
 *
 * Fonts are the build-only TTF instances in src/og/fonts/ plus the served Latin Extended and Anek
 * Latin files. A character none of them has fails the build instead of drawing a blank box.
 */
import { readFile } from 'node:fs/promises';
import { Resvg } from '@resvg/resvg-js';
import satori from 'satori';
import { colorTokens, type Room } from '../lib/tokens.ts';
import { titleSize, type Card } from './card.ts';

export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;

interface Palette {
  readonly paper: string;
  readonly ink: string;
  readonly ink2: string;
  readonly ink3: string;
  /** The rule above the byline: the accent, or a room's own band (Tallyo's gradient). */
  readonly band: string;
}

type Font = Parameters<typeof satori>[1]['fonts'][number];

export interface CardAssets {
  readonly fonts: Font[];
  readonly palettes: Readonly<Record<Room, Palette>>;
  /** The name plate's SVG, its fill left as currentColor. */
  readonly plate: string;
  /** The house's light paper, behind the app icon (the cards use the dark plate). */
  readonly iconBackground: string;
}

const FONT_FILES = [
  ['Archivo Expanded', 700, 'src/og/fonts/archivo-expanded-700.ttf'],
  ['Archivo Expanded', 700, 'src/assets/fonts/archivo/archivo-400-ext.woff2'],
  ['Archivo', 400, 'src/og/fonts/archivo-400.ttf'],
  ['Archivo', 400, 'src/assets/fonts/archivo/archivo-400-ext.woff2'],
  ['JetBrains Mono', 400, 'src/og/fonts/jetbrains-mono-400.ttf'],
  ['Anek Latin', 500, 'src/assets/fonts/anek-latin/anek-latin-500.woff2'],
] as const;

function palette(css: string, room: Room): Palette {
  const tokens = colorTokens(css, room, 'light');
  const token = (name: string) => {
    const value = tokens.get(name);
    if (!value) throw new Error(`tokens.css has no light ${name} for the ${room} room`);
    return value;
  };
  // Tallyo's band is its icon gradient (decoration only), as in its room on the site.
  const gradient =
    room === 'tallyo'
      ? /\[data-room='tallyo'\]\s*\{[^}]*--brand-gradient:\s*([^;]+);/.exec(css)?.[1]
      : undefined;
  // The house card is the dark figure plate, as a project's diagram sits on the site; a room keeps
  // its own light paper.
  if (room === 'house') {
    return {
      paper: token('--plate'),
      ink: token('--on-plate'),
      ink2: token('--on-plate'),
      ink3: token('--on-plate-2'),
      band: token('--plate-accent'),
    };
  }
  return {
    paper: token('--paper'),
    ink: token('--ink'),
    ink2: token('--ink-2'),
    ink3: token('--ink-3'),
    band: gradient ?? token('--accent'),
  };
}

/** Reads the fonts, colors and plate from the project at `root`. */
export async function loadCardAssets(root: URL): Promise<CardAssets> {
  const read = (path: string) => readFile(new URL(path, root));
  const css = (await read('src/styles/tokens.css')).toString('utf8');
  const fonts = await Promise.all(
    FONT_FILES.map(async ([name, weight, path]) => ({
      name,
      weight,
      style: 'normal' as const,
      data: await read(path),
    })),
  );
  return {
    fonts,
    palettes: {
      house: palette(css, 'house'),
      nadira: palette(css, 'nadira'),
      tallyo: palette(css, 'tallyo'),
    },
    plate: (await read('src/assets/plate/name-devanagari.svg')).toString('utf8'),
    iconBackground: colorTokens(css, 'house', 'light').get('--paper') ?? '#fff',
  };
}

interface Node {
  readonly type: string;
  readonly props: Readonly<Record<string, unknown>>;
}

function box(style: Record<string, unknown>, ...children: (Node | string)[]): Node {
  return {
    type: 'div',
    props: { style, children: children.length === 1 ? children[0] : children },
  };
}

function svgDataUri(svg: string): string {
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

/** The plate's aspect ratio, from its viewBox. */
function plateRatio(plate: string): number {
  const [, , width = 1, height = 1] =
    /viewBox="([^"]+)"/.exec(plate)?.[1]?.split(/\s+/).map(Number) ?? [];
  return width / height;
}

/** The card as a tree Satori lays out. */
export function cardTree(card: Card, assets: CardAssets): Node {
  const colors = assets.palettes[card.room];
  const plateHeight = 40;
  const size = titleSize(card.title);
  return box(
    {
      width: CARD_WIDTH,
      height: CARD_HEIGHT,
      boxSizing: 'border-box',
      display: 'flex',
      flexDirection: 'column',
      padding: '64px 72px 56px',
      backgroundColor: colors.paper,
      color: colors.ink,
      fontFamily: 'Archivo',
    },
    box(
      {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        height: 48,
      },
      box({ fontFamily: 'JetBrains Mono', fontSize: 26, color: colors.ink3 }, card.kicker),
      {
        type: 'img',
        props: {
          src: svgDataUri(assets.plate.replace('fill="currentColor"', `fill="${colors.ink}"`)),
          width: Math.round(plateHeight * plateRatio(assets.plate)),
          height: plateHeight,
        },
      },
    ),
    box(
      { display: 'flex', flexDirection: 'column', justifyContent: 'center', flexGrow: 1 },
      box(
        {
          display: 'block',
          fontFamily: card.room === 'nadira' ? 'Anek Latin' : 'Archivo Expanded',
          fontWeight: card.room === 'nadira' ? 500 : 700,
          fontSize: size,
          lineHeight: 1.06,
          letterSpacing: card.room === 'nadira' ? '-0.015em' : '-0.025em',
          textWrap: 'balance',
          lineClamp: 3,
        },
        card.title,
      ),
      box(
        {
          display: 'block',
          marginTop: 28,
          fontSize: 30,
          lineHeight: 1.4,
          color: colors.ink2,
          textWrap: 'pretty',
          lineClamp: 3,
        },
        card.description,
      ),
    ),
    box({ height: card.room === 'tallyo' ? 6 : 4, backgroundImage: band(colors.band) }),
    box(
      {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'baseline',
        marginTop: 20,
      },
      box({ fontSize: 30 }, 'Shiva Thapa'),
      box({ fontFamily: 'JetBrains Mono', fontSize: 24, color: colors.ink3 }, 'shiva-thapa.com.np'),
    ),
  );
}

/** A band of one color or a gradient, as a background image. */
function band(value: string): string {
  return value.startsWith('linear-gradient') ? value : `linear-gradient(${value}, ${value})`;
}

function rasterize(svg: string, width: number): Buffer {
  return new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render().asPng();
}

/** One card as a PNG. */
export async function renderCard(card: Card, assets: CardAssets): Promise<Buffer> {
  const svg = await satori(cardTree(card, assets) as Parameters<typeof satori>[0], {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    fonts: assets.fonts,
    loadAdditionalAsset: async (_code: string, segment: string) => {
      throw new Error(`the card fonts have no glyph for "${segment}" in "${card.title}"`);
    },
  });
  return rasterize(svg, CARD_WIDTH);
}

/**
 * The favicon (public/favicon.svg) at `size` pixels, in its light colors. An app icon is opaque
 * and needs room around the mark, since launchers round its corners: `background` fills it and
 * `margin` (a fraction of the mark's box) widens the view on every side.
 */
export function renderIcon(
  favicon: string,
  size: number,
  { background, margin = 0 }: { background?: string; margin?: number } = {},
): Buffer {
  const viewBox = /viewBox="([^"]+)"/.exec(favicon)?.[1]?.split(/\s+/).map(Number);
  const [x = 0, y = 0, width = 0, height = 0] = viewBox ?? [];
  if (!viewBox || width <= 0 || height <= 0) throw new Error('public/favicon.svg has no viewBox');
  const box = [
    x - width * margin,
    y - height * margin,
    width * (1 + 2 * margin),
    height * (1 + 2 * margin),
  ];
  const fill = background
    ? `<rect x="${box[0]}" y="${box[1]}" width="${box[2]}" height="${box[3]}" fill="${background}"/>`
    : '';
  const svg = favicon
    // The dark-scheme rule is for browser tabs; a raster icon keeps the light colors.
    .replace(/@media[^{]*\{[^{}]*\{[^}]*\}\s*\}/g, '')
    .replace(/viewBox="[^"]+"/, `viewBox="${box.join(' ')}"`)
    .replace(/(<svg[^>]*>)/, `$1${fill}`);
  return rasterize(svg, size);
}

/** A .ico holding one PNG image (Windows Vista onwards, and every browser). */
export function icoFromPng(png: Buffer, size: number): Buffer {
  const header = Buffer.alloc(22);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(1, 4); // one image
  header.writeUInt8(size >= 256 ? 0 : size, 6); // width (0 means 256)
  header.writeUInt8(size >= 256 ? 0 : size, 7); // height
  header.writeUInt8(0, 8); // no palette
  header.writeUInt8(0, 9); // reserved
  header.writeUInt16LE(1, 10); // color planes
  header.writeUInt16LE(32, 12); // bits per pixel
  header.writeUInt32LE(png.length, 14); // image size
  header.writeUInt32LE(22, 18); // image offset
  return Buffer.concat([header, png]);
}
