import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  checkUrlContract,
  existsIn,
  NADIRA_PAGES,
  parseContract,
  parseRedirects,
  type ContractInput,
} from '../../guards/src/urlContract.ts';

const REDIRECTS = `# comment
/products/nadira  /nadira          301
/blog/*           /writing/:splat  301
/rss.xml          /feed.xml        301
/resume           /cv              301
`;

const built = new Set(['/', '/nadira', '/writing', '/cv', '/feed.xml', '/about']);

function input(overrides: Partial<ContractInput> = {}): ContractInput {
  return {
    contract: ['/', '/about', '/feed.xml'],
    redirects: parseRedirects(REDIRECTS),
    pages: [
      { route: '/', indexable: true },
      { route: '/about', indexable: true },
      { route: '/_design', indexable: false },
    ],
    exists: (url) => built.has(url),
    ...overrides,
  };
}

const levels = (findings: readonly { level: string; message: string }[]) =>
  findings.map((finding) => `${finding.level}: ${finding.message}`);

describe('parseRedirects and parseContract', () => {
  it('read rules and URLs, skipping comments and blank lines', () => {
    expect(parseRedirects(REDIRECTS)[1]).toEqual({
      from: '/blog/*',
      to: '/writing/:splat',
      status: '301',
      line: 3,
    });
    expect(parseContract('# The contract\n/\n\n/about\n')).toEqual(['/', '/about']);
  });
});

describe('checkUrlContract', () => {
  it('passes when every promised URL answers and every redirect leads somewhere', () => {
    expect(checkUrlContract(input())).toEqual([]);
  });

  it('accepts a promised URL that a 301 now serves', () => {
    expect(
      checkUrlContract(
        input({ contract: ['/', '/about', '/resume', '/blog/old-post', '/rss.xml'] }),
      ),
    ).toEqual([]);
  });

  it('fails a promised URL that no longer answers', () => {
    expect(levels(checkUrlContract(input({ contract: ['/', '/about', '/talks'] })))).toEqual([
      'error: /talks no longer answers: restore it, or add a 301 in public/_redirects',
    ]);
  });

  it('wants every redirect to be a 301 to something that exists, outside /nadira', () => {
    const redirects = parseRedirects(
      '/old  /gone  301\n/temp  /about  302\n/nadira/old  /about  301\n/lonely\n',
    );
    expect(levels(checkUrlContract(input({ redirects })))).toEqual([
      'error: line 1: /old leads to /gone, which does not exist',
      'error: line 2: /temp must say 301: a moved page moves for good',
      "error: line 3: /nadira/old claims /nadira, which is kept for Nadira's pages",
      'error: line 4: /lonely is not a "from to 301" rule',
    ]);
  });

  it('keeps /nadira for Nadira’s own pages', () => {
    expect(NADIRA_PAGES.test('/nadira/docs/getting-started')).toBe(true);
    const pages = [
      { route: '/nadira/architecture', indexable: true },
      { route: '/nadira/blog', indexable: false },
    ];
    expect(
      levels(
        checkUrlContract(input({ contract: ['/nadira/architecture'], pages, exists: () => true })),
      ),
    ).toEqual([
      "error: /nadira/blog is in /nadira, which holds only Nadira's architecture, changelog, features and docs",
    ]);
  });

  it('asks for a published page to join the contract', () => {
    expect(levels(checkUrlContract(input({ contract: ['/'] })))).toEqual([
      'warning: /about is published but not in the contract: add it, so it keeps answering',
    ]);
  });
});

describe('existsIn', () => {
  it('finds pages without .html and files by their own name', async () => {
    const dist = await mkdtemp(path.join(tmpdir(), 'url-contract-'));
    await mkdir(path.join(dist, '.well-known'));
    await writeFile(path.join(dist, 'index.html'), '');
    await writeFile(path.join(dist, 'about.html'), '');
    await writeFile(path.join(dist, '.well-known', 'security.txt'), '');
    const exists = existsIn(dist);
    expect(['/', '/about', '/.well-known/security.txt'].map(exists)).toEqual([true, true, true]);
    expect(['/contact', '/about.txt'].map(exists)).toEqual([false, false]);
  });
});
