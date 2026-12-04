/**
 * Reads the colour tokens out of tokens.css, so the contrast test and the design specimen use
 * exactly what ships instead of a copy that can drift.
 *
 * Only colour declarations are read: `light-dark(#light, #dark)`, a plain hex value, or `var()`
 * pointing at one of those. Rooms are modelled the way CSS inherits custom properties: a token a
 * room does not re-declare keeps the value computed at `:root`, even if it refers to a token the
 * room overrides (which is why each room re-declares `--focus`).
 */

export type Scheme = 'light' | 'dark';
export type Room = 'house' | 'nadira' | 'tallyo';

export const SCHEMES: readonly Scheme[] = ['light', 'dark'];
export const ROOMS: readonly Room[] = ['house', 'nadira', 'tallyo'];

const ROOM_SELECTORS: Record<Room, string> = {
  house: ':root',
  nadira: "[data-room='nadira']",
  tallyo: "[data-room='tallyo']",
};

const HEX = '#[0-9a-f]{3}(?:[0-9a-f]{3})?';
const LIGHT_DARK = new RegExp(`^light-dark\\(\\s*(${HEX})\\s*,\\s*(${HEX})\\s*\\)$`, 'i');
const PLAIN_HEX = new RegExp(`^${HEX}$`, 'i');
const REFERENCE = /^var\(\s*(--[a-z0-9-]+)\s*\)$/i;

type Declarations = ReadonlyMap<string, string>;

/** Custom-property declarations of every innermost rule, keyed by selector. */
function declarationsBySelector(css: string): Map<string, Map<string, string>> {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const blocks = new Map<string, Map<string, string>>();
  for (const [, selector = '', body = ''] of source.matchAll(/([^{};]+)\{([^{}]*)\}/g)) {
    const declarations = blocks.get(selector.trim()) ?? new Map<string, string>();
    for (const declaration of body.split(';')) {
      const colon = declaration.indexOf(':');
      const name = declaration.slice(0, colon).trim();
      if (colon > 0 && name.startsWith('--')) {
        declarations.set(name, declaration.slice(colon + 1).trim());
      }
    }
    blocks.set(selector.trim(), declarations);
  }
  return blocks;
}

function resolveColor(
  value: string,
  scheme: Scheme,
  lookup: (name: string) => string | undefined,
  seen: ReadonlySet<string> = new Set(),
): string | undefined {
  const reference = REFERENCE.exec(value);
  if (reference?.[1]) {
    const name = reference[1];
    const target = seen.has(name) ? undefined : lookup(name);
    return target === undefined
      ? undefined
      : resolveColor(target, scheme, lookup, new Set([...seen, name]));
  }
  const pair = LIGHT_DARK.exec(value);
  if (pair?.[1] && pair[2]) {
    return (scheme === 'light' ? pair[1] : pair[2]).toLowerCase();
  }
  return PLAIN_HEX.test(value) ? value.toLowerCase() : undefined;
}

function resolveAll(
  declarations: Declarations,
  scheme: Scheme,
  lookup: (name: string) => string | undefined,
) {
  const colors = new Map<string, string>();
  for (const [name, value] of declarations) {
    const color = resolveColor(value, scheme, lookup);
    if (color) {
      colors.set(name, color);
    }
  }
  return colors;
}

/** Every colour token as a hex value, for one room in one scheme. Names keep their `--`. */
export function colorTokens(css: string, room: Room, scheme: Scheme): ReadonlyMap<string, string> {
  const blocks = declarationsBySelector(css);
  const house = blocks.get(ROOM_SELECTORS.house) ?? new Map<string, string>();
  const houseColors = resolveAll(house, scheme, (name) => house.get(name));
  if (room === 'house') {
    return houseColors;
  }
  const own = blocks.get(ROOM_SELECTORS[room]) ?? new Map<string, string>();
  const roomColors = resolveAll(own, scheme, (name) => own.get(name) ?? house.get(name));
  return new Map([...houseColors, ...roomColors]);
}
