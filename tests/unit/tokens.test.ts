import { describe, expect, it } from 'vitest';
import { colorTokens } from '../../src/lib/tokens.ts';

const css = `
@layer tokens {
  :root {
    --paper: light-dark(#ffffff, #000000);
    --accent: light-dark(#aa0000, #ff8888);
    --focus: var(--accent);
    --size: 1rem;
  }
  @media (width >= 480px) {
    :root { --grid: 6; }
  }
  [data-room='nadira'] {
    --accent: light-dark(#0000aa, #8888ff);
  }
  [data-room='tallyo'] {
    --accent: #00aa00;
    --focus: var(--accent);
  }
}`;

describe('colorTokens', () => {
  it('reads light-dark pairs for the chosen scheme and skips non-colours', () => {
    const light = colorTokens(css, 'house', 'light');
    expect(light.get('--paper')).toBe('#ffffff');
    expect(colorTokens(css, 'house', 'dark').get('--paper')).toBe('#000000');
    expect(light.has('--size')).toBe(false);
  });

  it('resolves references where they are declared, as CSS inheritance does', () => {
    // Nadira does not re-declare --focus, so it keeps the value computed at :root.
    expect(colorTokens(css, 'nadira', 'light').get('--focus')).toBe('#aa0000');
    expect(colorTokens(css, 'nadira', 'light').get('--accent')).toBe('#0000aa');
    // Tallyo re-declares it, so it follows Tallyo's accent.
    expect(colorTokens(css, 'tallyo', 'dark').get('--focus')).toBe('#00aa00');
  });
});
