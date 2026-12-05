import { describe, expect, it } from 'vitest';
import { checkMediaAlt } from '../../guards/src/mediaAlt.ts';
import { messages, page } from './guardFixtures.ts';

const check = (body: string) => messages(checkMediaAlt(page(body)));

describe('mediaAlt', () => {
  it('passes described images, decorative images and named or hidden SVGs', () => {
    expect(
      check(
        [
          '<img src="/a.png" alt="The library screen on a Pixel 8">',
          '<img src="/rule.png" alt="">',
          '<svg role="img" aria-labelledby="t"><title id="t">A module graph</title></svg>',
          '<svg role="img"><title>Name plate</title></svg>',
          '<svg role="img" aria-label="Logo"></svg>',
          '<svg aria-hidden="true"><path d="M0 0"/></svg>',
          '<span aria-hidden="true"><svg><path d="M0 0"/></svg></span>',
        ].join(''),
      ),
    ).toEqual([]);
  });

  it('fails a missing alt, a file name and a placeholder', () => {
    expect(check('<img src="/a.png">')).toEqual([
      '<img src="/a.png"> has no alt: describe it, or use alt="" for decoration',
    ]);
    expect(check('<img src="/a.png" alt="IMG_2041.jpg">')).toEqual([
      '<img src="/a.png"> has alt="IMG_2041.jpg", which describes nothing',
    ]);
    expect(check('<img src="/a.png" alt="screenshot 2">')).toHaveLength(1);
  });

  it('fails an SVG that is neither hidden nor a named image', () => {
    expect(check('<svg><path d="M0 0"/></svg>')).toEqual([
      'an <svg> is neither aria-hidden="true" nor role="img"',
    ]);
    expect(check('<svg role="img"><path d="M0 0"/></svg>')).toEqual([
      'an <svg role="img"> has no name: give it a <title> or aria-label',
    ]);
  });
});
