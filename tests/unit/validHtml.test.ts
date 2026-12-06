import { describe, expect, it } from 'vitest';
import { checkHtml } from '../../guards/src/validHtml.ts';
import type { Page } from '../../guards/types.ts';

/** A complete page, as html-validate expects one. */
const page = (main: string): Page => ({
  file: 'writing.html',
  route: '/writing',
  html: `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <title>Writing</title>
  </head>
  <body>
    <main>${main}</main>
  </body>
</html>
`,
});

const messages = async (main: string) => (await checkHtml(page(main))).map((f) => f.message);

describe('checkHtml', () => {
  it('passes conforming markup, with the deliberate list role and indentation', async () => {
    expect(
      await messages(`
        <h1>Writing</h1>
        <ul role="list"><li><a href="/writing/a">A</a></li></ul>
        <nav aria-label="Sections"><a href="/">Home</a></nav>
        <nav aria-label="Sections"><a href="/">Home</a></nav>`),
    ).toEqual([]);
  });

  it('fails markup that does not conform, with the line and rule', async () => {
    expect(await messages('<h1>Writing</h1><button>Go</button><code><div>x</div></code>')).toEqual([
      'line 8: <button> is missing recommended "type" attribute (no-implicit-button-type)',
      'line 8: <div> element is not permitted as content under <code> (element-permitted-content)',
    ]);
  });

  it("leaves Expressive Code's own markup to it", async () => {
    expect(
      await messages(
        '<h1>Writing</h1><div class="expressive-code"><link rel="stylesheet" href="/_astro/ec.css"/><pre><code><div class="ec-line">x</div></code></pre><button title="Copy"></button></div>',
      ),
    ).toEqual([]);
  });
});
