import { describe, expect, it } from 'vitest';
import { contrastRatio, formatRatio, parseHex, relativeLuminance } from '../../src/lib/color.ts';

describe('color', () => {
  it('parses six- and three-digit hex values', () => {
    expect(parseHex('#b3122e')).toEqual([179, 18, 46]);
    expect(parseHex('#FFF')).toEqual([255, 255, 255]);
    expect(() => parseHex('crimson')).toThrow('not a hex colour');
  });

  it('computes WCAG 2.x luminance and contrast', () => {
    expect(relativeLuminance([0, 0, 0])).toBe(0);
    expect(relativeLuminance([255, 255, 255])).toBe(1);
    expect(contrastRatio('#000', '#fff')).toBe(21);
    expect(contrastRatio('#777', '#777')).toBe(1);
    expect(contrastRatio('#fff', '#000')).toBe(contrastRatio('#000', '#fff'));
  });

  it('rounds ratios down, so a value never rounds up into passing', () => {
    expect(formatRatio(4.4999)).toBe('4.49');
    expect(formatRatio(16.149)).toBe('16.14');
  });
});
