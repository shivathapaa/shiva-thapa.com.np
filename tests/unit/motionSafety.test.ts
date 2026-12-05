import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkMotionCss, inlineStyles, motionSafety } from '../../guards/src/motionSafety.ts';
import { page } from './guardFixtures.ts';

const errors = (css: string) => checkMotionCss(css, 'a.css').map((finding) => finding.message);

describe('checkMotionCss', () => {
  it('passes motion under prefers-reduced-motion: no-preference, minified or not', () => {
    expect(
      errors(
        '@layer motion{@media (prefers-reduced-motion:no-preference){a{transition:color .15s}.x{animation:spin 1s}}}',
      ),
    ).toEqual([]);
    expect(
      errors(
        '@media screen and (prefers-reduced-motion: no-preference) and (hover: hover) { .arrow { transition: transform 150ms; } }',
      ),
    ).toEqual([]);
  });

  it('passes declarations that stop motion, wherever they are', () => {
    expect(
      errors(
        '@media (prefers-reduced-motion: reduce){.copy button{transition:none}}:root[data-save-data]::view-transition-old(*){animation:none}',
      ),
    ).toEqual([]);
  });

  it('passes keyframes that move transform, opacity and clip-path', () => {
    expect(
      errors(
        '@keyframes roll{0%{opacity:0;transform:translateY(4px)}to{clip-path:inset(0)}}@media (prefers-reduced-motion:no-preference){.d{animation:roll 1s}}',
      ),
    ).toEqual([]);
  });

  it('leaves the vendor layer to the runtime tests', () => {
    expect(
      errors(
        '@layer vendor{.expressive-code .copy button{transition-duration:.2s;transition-property:opacity}}',
      ),
    ).toEqual([]);
  });

  it('fails motion outside the media query, or under reduce', () => {
    expect(errors('.x{animation:spin 1s linear infinite}')).toEqual([
      '"animation: spin 1s linear infinite" in .x is not under prefers-reduced-motion: no-preference',
    ]);
    expect(errors('@media (prefers-reduced-motion: reduce){a{transition:color .2s}}')).toHaveLength(
      1,
    );
    expect(errors('@supports (animation-timeline: view()){.y{animation-name:rise}}')).toHaveLength(
      1,
    );
    expect(errors('html{scroll-behavior:smooth}')).toHaveLength(1);
    expect(errors('html{scroll-behavior:auto}')).toEqual([]);
  });

  it('fails keyframes that move anything else', () => {
    expect(errors('@keyframes grow{from{width:0}to{width:100%}}')).toEqual([
      '@keyframes grow changes width: animate only transform, opacity and clip-path',
    ]);
  });

  it('fails a view-transition opt-in outside the media query', () => {
    expect(errors('@view-transition{navigation:auto}')).toEqual([
      '@view-transition is not under prefers-reduced-motion: no-preference',
    ]);
    expect(
      errors('@media (prefers-reduced-motion: no-preference){@view-transition{navigation:auto}}'),
    ).toEqual([]);
  });

  it('is not fooled by braces and semicolons in strings and comments', () => {
    expect(
      errors(
        '/* a{animation:x 1s} */.q::before{content:"a{animation:x 1s;}"}@media (prefers-reduced-motion:no-preference){.r{animation:x 1s}}',
      ),
    ).toEqual([]);
  });
});

describe('motionSafety', () => {
  it('checks every stylesheet in dist and each inline style block once', async () => {
    const dist = await mkdtemp(path.join(tmpdir(), 'motion-'));
    await mkdir(path.join(dist, '_astro'));
    await writeFile(path.join(dist, '_astro', 'site.css'), '.spin{animation:spin 1s}');
    const inline = '<style>.fade{transition:opacity .3s}</style>';
    const pages = [page('', '/', inline), page('', '/b', inline)];
    expect(inlineStyles(pages[0]!)).toEqual(['.fade{transition:opacity .3s}']);
    const findings = await motionSafety.run({ distDir: dist, pages, content: {} as never });
    expect(findings.map((finding) => finding.file)).toEqual([
      path.join('_astro', 'site.css'),
      'index.html',
    ]);
  });
});
