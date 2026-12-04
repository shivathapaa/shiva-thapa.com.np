import { describe, expect, it } from 'vitest';
import { routeOf } from '../../guards/lib/pages.ts';
import { checkHeadingOutline } from '../../guards/src/headingOutline.ts';

const page = (body: string, head = '') => ({
  file: 'index.html',
  route: '/',
  html: `<!doctype html><html><head>${head}</head><body>${body}</body></html>`,
});
const framed = (main: string) =>
  `<header><a href="/">Home</a></header><main>${main}</main><footer>Footer</footer>`;
const messages = (body: string) =>
  checkHeadingOutline(page(body)).map((finding) => finding.message);

describe('headingOutline', () => {
  it('passes a page with one h1, a clean outline and all landmarks', () => {
    expect(messages(framed('<h1>Title</h1><h2>A</h2><h3>B</h3><h2>C</h2><h3>D</h3>'))).toEqual([]);
  });

  it('flags a missing h1 and a repeated h1', () => {
    expect(messages(framed('<h2>Only a section</h2>'))).toContain(
      'expected exactly one <h1>, found 0',
    );
    expect(messages(framed('<h1>One</h1><h1>Two</h1>'))).toContain(
      'expected exactly one <h1>, found 2',
    );
  });

  it('flags a skipped heading level', () => {
    expect(messages(framed('<h1>Title</h1><h3>Too deep</h3>'))).toEqual([
      'heading level skipped: <h3> "Too deep" follows <h1>',
    ]);
  });

  it('allows climbing back up any number of levels', () => {
    expect(messages(framed('<h1>T</h1><h2>A</h2><h3>B</h3><h4>C</h4><h2>D</h2>'))).toEqual([]);
  });

  it('flags an empty heading but accepts an image with alt text', () => {
    expect(messages(framed('<h1>Title</h1><h2> </h2>'))).toEqual([
      'empty heading: <h2> has no text or accessible name',
    ]);
    expect(messages(framed('<h1><img src="/logo.svg" alt="Shiva Thapa"></h1>'))).toEqual([]);
  });

  it('ignores headings that are hidden or inside a template', () => {
    expect(
      messages(framed('<h1>Title</h1><template><h1>Copy</h1></template><h4 hidden>Gone</h4>')),
    ).toEqual([]);
  });

  it('requires one main, a page-level header and a page-level footer', () => {
    expect(messages('<main><h1>Title</h1></main>')).toEqual([
      'missing a page-level <header> (banner landmark)',
      'missing a page-level <footer> (contentinfo landmark)',
    ]);
    expect(
      messages(
        '<header>H</header><main><article><header>Card</header><h1>T</h1></article></main><footer>F</footer>',
      ),
    ).toEqual([]);
    expect(messages('<header>H</header><h1>T</h1><footer>F</footer>')).toContain(
      'expected exactly one <main> landmark, found 0',
    );
  });

  it('does not count a header nested in an article as the banner', () => {
    expect(
      messages('<main><article><header>Card</header><h1>T</h1></article></main><footer>F</footer>'),
    ).toContain('missing a page-level <header> (banner landmark)');
  });

  it('skips meta-refresh redirect pages', () => {
    const redirect = page('', '<meta http-equiv="refresh" content="0;url=/new">');
    expect(checkHeadingOutline(redirect)).toEqual([]);
  });
});

describe('routeOf', () => {
  it.each([
    ['index.html', '/'],
    ['about.html', '/about'],
    ['404.html', '/404'],
    ['writing/index.html', '/writing'],
    ['writing/foo.html', '/writing/foo'],
  ])('%s is served at %s', (file, route) => {
    expect(routeOf(file)).toBe(route);
  });
});
