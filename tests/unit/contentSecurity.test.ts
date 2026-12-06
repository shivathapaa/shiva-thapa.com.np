import { describe, expect, it } from 'vitest';
import { checkPage, checkPolicy } from '../../guards/src/contentSecurity.ts';
import { contentSecurityPolicy, hashSource } from '../../src/lib/csp.ts';
import { messages, page } from './guardFixtures.ts';

const BOOT = 'document.documentElement.dataset.js=""';
const LAYERS = '@layer reset, tokens;';
const POLICY = contentSecurityPolicy([
  { scripts: [hashSource(BOOT)], styles: [hashSource(LAYERS)] },
]);
const HEADERS = `/*\n  Content-Security-Policy: ${POLICY}\n`;

const check = (body: string, head = '') =>
  messages(checkPage(page(body, '/writing', head), POLICY));

describe('checkPolicy', () => {
  it('passes the policy the build writes', () => {
    expect(checkPolicy(HEADERS)).toEqual([]);
  });

  it('fails when there is no policy, or it lets scripts or styles in some other way', () => {
    expect(messages(checkPolicy(undefined))).toEqual([
      'no Content-Security-Policy in the /* rule; site-files writes it at build',
    ]);
    expect(messages(checkPolicy('/*\n  X-Frame-Options: DENY\n'))).toHaveLength(1);
    const loose = HEADERS.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'");
    expect(messages(checkPolicy(loose))).toEqual([
      "script-src allows 'unsafe-inline': only the site itself and hashes",
    ]);
    const foreign = HEADERS.replace("style-src 'self'", "style-src 'self' https://cdn.example");
    expect(messages(checkPolicy(foreign))).toEqual([
      'style-src allows https://cdn.example: only the site itself and hashes',
    ]);
  });

  it('fails a line longer than Cloudflare reads', () => {
    const long = `/*\n  Content-Security-Policy: ${POLICY}; ${"img-src 'self' ".repeat(150)}\n`;
    expect(messages(checkPolicy(long))[0]).toMatch(/^the policy line is \d+ characters/);
  });
});

describe('checkPage', () => {
  it('passes hashed inline code, data blocks, and loads from the site itself', () => {
    expect(
      check(
        '<img src="/og/index.png" alt="" srcset="/a.png 1x, /b.png 2x"><img src="data:image/png;base64,AA" alt="">',
        `<script>${BOOT}</script><style>${LAYERS}</style>
         <script type="application/ld+json">{"@type":"Person"}</script>
         <link rel="stylesheet" href="/_astro/a.css"><script type="module" src="https://shiva-thapa.com.np/_astro/b.js"></script>
         <link rel="canonical" href="https://shiva-thapa.com.np/writing"><link rel="me" href="https://github.com/shivathapaa">`,
      ),
    ).toEqual([]);
  });

  it('fails inline code the policy does not name', () => {
    expect(check('', '<script type="module">other()</script><style>p{}</style>')).toEqual([
      'an inline <script type="module"> is not among script-src\'s hashes',
      "an inline <style> is not among style-src's hashes",
    ]);
  });

  it('allows style attributes only in Expressive Code', () => {
    expect(
      check('<div class="expressive-code"><pre><span style="--0:#191816">a</span></pre></div>'),
    ).toEqual([]);
    expect(check('<p style="color:red">a</p>')).toEqual([
      '<p> has a style attribute: only Expressive Code may use them; use a class and tokens',
    ]);
  });

  it('fails inline event handlers and javascript: URLs, which the policy refuses quietly', () => {
    expect(check('<button onclick="go()">Go</button><a href=" JavaScript:go()">Go</a>')).toEqual([
      '<button onclick>: the policy refuses inline event handlers; listen in a script',
      '<a href> holds a javascript: URL, which the policy refuses',
    ]);
  });

  it('fails anything loaded from another origin', () => {
    const findings = check(
      '<img src="https://img.example/a.png" alt=""><iframe src="//frame.example/" title="f"></iframe><img srcset="/a.png 1x, https://img.example/b.png 2x" alt="">',
      '<link rel="stylesheet" href="https://cdn.example/a.css"><script src="https://cdn.example/a.js"></script>',
    );
    expect(findings).toHaveLength(5);
    expect(findings[0]).toBe(
      '<link> loads https://cdn.example/a.css, from an origin the policy does not allow: allow that origin alone in src/lib/csp.ts and name it on /colophon',
    );
  });
});
