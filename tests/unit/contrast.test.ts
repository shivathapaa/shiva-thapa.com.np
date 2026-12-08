import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import ecConfig, { darkTheme, lightTheme } from '../../ec.config.mjs';
import { contrastRatio } from '../../src/lib/color.ts';
import { colorTokens, ROOMS, SCHEMES, type Room, type Scheme } from '../../src/lib/tokens.ts';

const css = readFileSync(new URL('../../src/styles/tokens.css', import.meta.url), 'utf8');

const TEXT = 4.5;
const NON_TEXT = 3;

/** Every text and control pair, in every room and scheme, with the WCAG 2.2 AA minimum. */
const PAIRS: readonly (readonly [foreground: string, background: string, minimum: number])[] = [
  ['--ink', '--paper', TEXT],
  ['--ink', '--paper-2', TEXT],
  ['--ink', '--surface', TEXT],
  ['--ink-2', '--surface', TEXT],
  ['--ink-3', '--surface', TEXT],
  ['--accent', '--surface', TEXT],
  ['--ink-2', '--paper', TEXT],
  ['--ink-3', '--paper', TEXT],
  ['--ink-3', '--paper-2', TEXT],
  ['--accent', '--paper', TEXT],
  ['--accent', '--paper-2', TEXT],
  ['--accent-strong', '--paper', TEXT],
  ['--ink', '--accent-wash', TEXT],
  ['--on-accent', '--accent', TEXT],
  ['--paper', '--ink', TEXT],
  ['--paper', '--ink-2', TEXT],
  ['--state-wait', '--paper', TEXT],
  ['--state-done', '--paper', TEXT],
  ['--ink', '--state-wait-fill', TEXT],
  ['--rule-strong', '--paper', NON_TEXT],
  ['--rule-strong', '--paper-2', NON_TEXT],
  ['--focus', '--paper', NON_TEXT],
  ['--violation', '--paper', NON_TEXT],
  // Figure plates are dark in both schemes.
  ['--on-plate', '--plate', TEXT],
  ['--on-plate-2', '--plate', TEXT],
  ['--plate-accent', '--plate', TEXT],
  ['--plate-wait', '--plate', TEXT],
  ['--plate-done', '--plate', TEXT],
  ['--plate-rule', '--plate', 1.5],
];

function ratio(room: Room, scheme: Scheme, foreground: string, background: string): number {
  const colors = colorTokens(css, room, scheme);
  const fore = colors.get(foreground);
  const back = colors.get(background);
  if (!fore || !back) {
    throw new Error(`${room} (${scheme}) lacks ${foreground} or ${background}`);
  }
  return contrastRatio(fore, back);
}

describe('contrast of the design tokens', () => {
  for (const room of ROOMS) {
    for (const scheme of SCHEMES) {
      it.each(PAIRS)(`${room}, ${scheme}: %s on %s ≥ %d`, (foreground, background, minimum) => {
        expect(ratio(room, scheme, foreground, background)).toBeGreaterThanOrEqual(minimum);
      });
    }
  }

  it.each(SCHEMES)("Nadira's apricot pair passes for text (%s)", (scheme) => {
    expect(ratio('nadira', scheme, '--apricot', '--apricot-wash')).toBeGreaterThanOrEqual(TEXT);
  });

  // The approved palette. A change here is a design decision, not a fix.
  it.each([
    ['--ink', '--paper', 17.13, 16.32],
    ['--ink-2', '--paper', 9.47, 10.07],
    ['--ink-3', '--paper', 5.76, 6.3],
    ['--ink-3', '--paper-2', 5.25, 5.35],
    ['--rule-strong', '--paper', 3.33, 3.98],
    ['--accent', '--paper', 6.25, 6.75],
    ['--accent', '--paper-2', 5.7, 5.74],
    ['--accent-strong', '--paper', 8.5, 9.58],
    ['--ink', '--accent-wash', 14.65, 12.3],
  ] as const)(
    'house %s on %s matches the approved palette',
    (foreground, background, light, dark) => {
      expect(ratio('house', 'light', foreground, background)).toBeCloseTo(light, 1);
      expect(ratio('house', 'dark', foreground, background)).toBeCloseTo(dark, 1);
    },
  );

  it('keeps every Expressive Code syntax colour readable on every code well', () => {
    expect(ecConfig.themes).toEqual([lightTheme, darkTheme]);
    for (const theme of [lightTheme, darkTheme]) {
      for (const room of ROOMS) {
        const well = colorTokens(css, room, theme.type).get('--paper-2') ?? '';
        for (const { settings } of theme.tokenColors) {
          expect(
            contrastRatio(settings.foreground, well),
            `${settings.foreground} in the ${room} room (${theme.type})`,
          ).toBeGreaterThanOrEqual(TEXT);
        }
      }
    }
  });
});
