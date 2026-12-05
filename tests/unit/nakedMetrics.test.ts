import { describe, expect, it } from 'vitest';
import { checkNakedMetrics, levelFor } from '../../guards/src/nakedMetrics.ts';
import { page } from './guardFixtures.ts';

const found = (body: string, route = '/writing') =>
  checkNakedMetrics(page(body, route)).map((finding) => finding.message.split('"')[1]);

describe('nakedMetrics', () => {
  it.each([
    ['<p>Nadira has 57 Gradle modules.</p>', '57 Gradle modules'],
    ['<p>Over 3,138 commits since April.</p>', '3,138 commits'],
    ['<p>100K+ downloads on Google Play.</p>', '100K+ downloads'],
    ['<p>Six apps from one 99-module codebase.</p>', 'Six apps'],
    ['<p>We shared 93% of the code.</p>', '93%'],
    ['<p>Cold start fell to 1,118 ms.</p>', '1,118 ms'],
    ['<p>It has <a href="/x">60 stars</a>.</p>', '60 stars'],
  ])('flags %s', (body, expected) => {
    expect(found(body)).toContain(expected);
  });

  it('catches a hyphenated count', () => {
    expect(found('<p>One 99-module codebase.</p>')).toEqual(['99-module']);
  });

  it.each([
    '<p>Aalekh has <data value="60" data-fact="aalekh-github-stars">60</data> stars.</p>',
    '<p>Count with <code>git rev-list --count --since 57.days</code>.</p>',
    '<pre>3,138 commits</pre>',
    '<p>Version 0.7.0 releases the plugin.</p>',
    '<p>Published <time datetime="2026-12-04">4 Dec 2026</time>.</p>',
    '<p>Two voices: prose and data.</p>',
    '<p data-metric-exempt="quoted title">One Codebase, Six Apps on the Play Store</p>',
    '<table data-metric-exempt="design tokens"><tr><td>150 ms</td></tr></table>',
  ])('leaves alone %s', (body) => {
    expect(found(body)).toEqual([]);
  });

  it('does not join a number and a noun across a sourced fact', () => {
    expect(found('<p>12 <data value="5" data-fact="x">5</data> modules</p>')).toEqual([]);
  });

  it('fails the home and work pages, warns elsewhere', () => {
    expect(levelFor('/')).toBe('error');
    expect(levelFor('/work/geokrishi-farm')).toBe('error');
    expect(levelFor('/writing')).toBe('warning');
    expect(checkNakedMetrics(page('<p>57 modules</p>', '/'))[0]?.level).toBe('error');
  });
});
