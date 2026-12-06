import { describe, expect, it } from 'vitest';
import { breadcrumbTrail, cardAlt, headingOf, SPECULATION_RULES } from '../../src/lib/seo.ts';
import { ogImagePath, routeOf } from '../../src/lib/urls.ts';

describe('routeOf', () => {
  it.each([
    ['/', '/'],
    ['/index.html', '/'],
    ['/about.html', '/about'],
    ['/about', '/about'],
    ['/writing/series/x.html', '/writing/series/x'],
    ['/writing/index.html', '/writing'],
    ['/work/', '/work'],
  ])('%s → %s', (pathname, route) => {
    expect(routeOf(pathname)).toBe(route);
  });
});

describe('ogImagePath', () => {
  it('puts every card under /og, home as index', () => {
    expect(ogImagePath('/')).toBe('/og/index.png');
    expect(ogImagePath('/work/geokrishi-farm')).toBe('/og/work/geokrishi-farm.png');
  });
});

describe('headingOf', () => {
  it('reads the first h1 as text, entities decoded and whitespace collapsed', () => {
    expect(headingOf('<p>x</p><h1 class="t">\n  Fish &amp; <em>chips</em>\n</h1><h1>No</h1>')).toBe(
      'Fish & chips',
    );
    expect(headingOf('<h2>Not a title</h2>')).toBe('');
  });
});

describe('breadcrumbTrail', () => {
  it('runs from Home through the section to the page', () => {
    expect(breadcrumbTrail('/work/geokrishi-farm', 'GeoKrishi Farm')).toEqual([
      { name: 'Home', path: '/' },
      { name: 'Work', path: '/work' },
      { name: 'GeoKrishi Farm', path: '/work/geokrishi-farm' },
    ]);
  });

  it('does not repeat a section for its own page', () => {
    expect(breadcrumbTrail('/about', 'About')).toEqual([
      { name: 'Home', path: '/' },
      { name: 'About', path: '/about' },
    ]);
  });

  it('files Nadira under Products, with pages in between when given', () => {
    expect(
      breadcrumbTrail('/nadira/architecture', 'How Nadira is built', [
        { name: 'Nadira', path: '/nadira' },
      ]).map((crumb) => crumb.name),
    ).toEqual(['Home', 'Products', 'Nadira', 'How Nadira is built']);
  });

  it('gives a page outside the sections only Home above it', () => {
    expect(breadcrumbTrail('/colophon', 'Colophon').map((crumb) => crumb.path)).toEqual([
      '/',
      '/colophon',
    ]);
  });
});

describe('cardAlt', () => {
  it('reads as the card does: the heading, then the description', () => {
    expect(cardAlt('About', 'Who I am.')).toBe('About. Who I am.');
    expect(cardAlt('If I solve it twice, it becomes a library.', 'Engineer.')).toBe(
      'If I solve it twice, it becomes a library. Engineer.',
    );
  });
});

describe('speculation rules', () => {
  it('prefetch same-site pages with moderate eagerness, and never prerender', () => {
    const rules = JSON.parse(SPECULATION_RULES) as Record<string, unknown[]>;
    expect(Object.keys(rules)).toEqual(['prefetch']);
    expect(rules['prefetch']).toEqual([
      expect.objectContaining({ source: 'document', eagerness: 'moderate' }),
    ]);
  });
});
