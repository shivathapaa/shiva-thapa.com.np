import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  contentSecurityPolicy,
  DIRECTIVES,
  directivesOf,
  hashSource,
  HEADERS_LINE_LIMIT,
  inlineCode,
  isExecuted,
  policyOf,
  withPolicy,
} from '../../src/lib/csp.ts';

const EMPTY = "'sha256-47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU='";

describe('hashSource', () => {
  it('is the quoted, base64 SHA-256 of the text, as browsers compute it', () => {
    expect(hashSource('')).toBe(EMPTY);
    expect(hashSource('é')).not.toBe(hashSource('e'));
  });
});

describe('isExecuted', () => {
  it('counts what a browser runs, not the data blocks it skips', () => {
    for (const type of [
      '',
      'module',
      'text/javascript',
      'importmap',
      'speculationrules',
      ' Module ',
    ]) {
      expect(isExecuted(type), type).toBe(true);
    }
    for (const type of ['application/ld+json', 'application/json', 'text/plain']) {
      expect(isExecuted(type), type).toBe(false);
    }
    expect(isExecuted(undefined)).toBe(true);
  });
});

describe('inlineCode', () => {
  it('hashes inline scripts that run and every <style>, nothing else', () => {
    const html = `<html><head>
      <script>boot()</script>
      <script type="application/ld+json">{"@type":"Person"}</script>
      <script type="speculationrules">{"prefetch":[]}</script>
      <script type="module" src="/_astro/a.js"></script>
      <style>@layer a, b;</style>
      </head><body><script type="module">x()</script></body></html>`;
    expect(inlineCode(html)).toEqual({
      scripts: [hashSource('boot()'), hashSource('{"prefetch":[]}'), hashSource('x()')],
      styles: [hashSource('@layer a, b;')],
    });
  });

  it('hashes the text exactly as served, entities and all', () => {
    const { scripts } = inlineCode('<script>a &amp;&amp; b</script>');
    expect(scripts).toEqual([hashSource('a &amp;&amp; b')]);
  });
});

describe('contentSecurityPolicy', () => {
  const policy = contentSecurityPolicy([
    { scripts: ["'sha256-b='", "'sha256-a='"], styles: ["'sha256-s='"] },
    { scripts: ["'sha256-a='"], styles: [] },
  ]);
  const directives = directivesOf(policy);

  it('allows each inline hash once, sorted, after the site itself', () => {
    expect(directives.get('script-src')).toEqual(["'self'", "'sha256-a='", "'sha256-b='"]);
    expect(directives.get('style-src')).toEqual(["'self'", "'sha256-s='"]);
  });

  it('keeps every directive, and nothing may frame, embed or post the site', () => {
    expect([...directives.keys()]).toEqual(Object.keys(DIRECTIVES));
    for (const name of ['frame-ancestors', 'object-src', 'base-uri', 'form-action', 'frame-src']) {
      expect(directives.get(name), name).toEqual(["'none'"]);
    }
    expect(directives.get('script-src-attr')).toEqual(["'none'"]);
  });

  it('never lets scripts run inline or from a string', () => {
    expect(policy).not.toMatch(/'unsafe-(?:eval|hashes)'/);
    expect(directives.get('script-src')).not.toContain("'unsafe-inline'");
    expect(directives.get('style-src')).not.toContain("'unsafe-inline'");
  });
});

describe('withPolicy and policyOf', () => {
  const headers = [
    '# comment',
    '/*',
    '  X-Content-Type-Options: nosniff',
    "  Content-Security-Policy: default-src 'none'",
    '',
    '/_astro/*',
    '  Content-Security-Policy: keep me',
    '',
  ].join('\n');

  it("replaces the /* rule's policy and no other", () => {
    const written = withPolicy(headers, "default-src 'self'");
    expect(policyOf(written)).toBe("default-src 'self'");
    expect(written).toContain('  Content-Security-Policy: keep me');
    expect(written.split('\n')).toHaveLength(headers.split('\n').length);
  });

  it('refuses a file without a policy line in /*, and a line Cloudflare would drop', () => {
    expect(() => withPolicy('/*\n  X-Frame-Options: DENY\n', 'x')).toThrow(/no Content-Security/);
    expect(() => withPolicy('/_astro/*\n  Content-Security-Policy: x\n', 'x')).toThrow();
    expect(() => withPolicy(headers, 'x'.repeat(HEADERS_LINE_LIMIT))).toThrow(/Cloudflare reads/);
  });

  it('finds the placeholder line in public/_headers', () => {
    const file = readFileSync(new URL('../../public/_headers', import.meta.url), 'utf8');
    expect(policyOf(file)).toBe("default-src 'none'");
    expect(policyOf(withPolicy(file, "default-src 'self'"))).toBe("default-src 'self'");
  });
});
