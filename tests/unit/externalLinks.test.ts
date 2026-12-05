import { describe, expect, it } from 'vitest';
import { checkExternalLinks } from '../../guards/src/externalLinks.ts';
import { messages, page } from './guardFixtures.ts';

const own = new Set(['https://github.com/shivathapaa', 'https://pypi.org/user/shivathapaa']);
const check = (body: string) => messages(checkExternalLinks(page(body), own));

describe('externalLinks', () => {
  it('passes https links, isolated new tabs and rel="me" on our own pages', () => {
    expect(
      check(
        [
          '<a href="https://example.org">Example</a>',
          '<a href="https://example.org" target="_blank" rel="noopener noreferrer">New tab</a>',
          '<a href="https://github.com/shivathapaa" rel="me">GitHub</a>',
          '<a href="https://pypi.org/user/shivathapaa/" rel="me">PyPI</a>',
          '<a href="/about">About</a>',
        ].join(''),
      ),
    ).toEqual([]);
  });

  it('fails a new tab without noopener, plain http and a stranger with rel="me"', () => {
    expect(check('<a href="https://example.org" target="_blank">X</a>')).toEqual([
      'https://example.org opens a new tab without rel="noopener"',
    ]);
    expect(check('<a href="http://example.org">X</a>')).toEqual([
      'http://example.org is plain http: link over https',
    ]);
    expect(check('<a href="https://github.com/someone-else" rel="me">X</a>')).toEqual([
      'rel="me" on https://github.com/someone-else, which is not in src/content/links.yaml',
    ]);
  });
});
