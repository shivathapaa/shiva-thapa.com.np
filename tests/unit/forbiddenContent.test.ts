import { describe, expect, it } from 'vitest';
import { digest, normalisePhrase, wordRuns } from '../../guards/lib/denylist.ts';
import { checkForbiddenContent, type Denylist } from '../../guards/src/forbiddenContent.ts';
import { messages, page } from './guardFixtures.ts';

const allowed = new Set(['hello@shiva-thapa.com.np']);
const none: Denylist = { pepper: undefined, digests: new Set<string>() };
const check = (body: string, denylist: Denylist = none) =>
  messages(checkForbiddenContent(page(body), allowed, denylist));

describe('forbiddenContent patterns', () => {
  it.each([
    ['<p>Served from 192.168.1.20 in the office.</p>', 'a private IP address: "192.168.1.20"'],
    [
      '<p>The API at api.example.internal answers.</p>',
      'an internal host name: "api.example.internal"',
    ],
    ['<p>Built in /Users/someone/Developer/app.</p>', 'a local file path: "/Users/someone"'],
    [
      '<p>Clone git@gitlab.example.com:team/app.git</p>',
      'a git SSH remote: "git@gitlab.example.com:"',
    ],
    [
      '<a href="mailto:someone@example.com">Mail</a>',
      'an email address that is not on the allowed list: "someone@example.com"',
    ],
  ])('flags %s', (body, expected) => {
    expect(check(body)).toContain(expected);
  });

  it.each([
    '<a href="mailto:hello@shiva-thapa.com.np">hello@shiva-thapa.com.np</a>',
    '<img src="/a/icon@2x.png" alt="An icon">',
    '<p><code>npm install @nepali-date-picker/core@3.3.0</code></p>',
    '<a href="https://medium.com/@shivathapaa">Medium</a>',
    '<a href="https://example.org/home/page">A page under /home on a website</a>',
    '<p>Version 10.2.3 shipped.</p>',
  ])('leaves alone %s', (body) => {
    expect(check(body)).toEqual([]);
  });
});

describe('forbiddenContent denylist', () => {
  const pepper = 'test-pepper';
  const denylist = { pepper, digests: new Set([digest(pepper, 'acme field programme')]) };

  it('normalises phrases the same way for the list and the page', () => {
    expect(normalisePhrase('  ACME   Field-Programme! ')).toBe('acme field programme');
    expect(wordRuns('a b c')).toEqual(new Set(['a', 'a b', 'a b c', 'b', 'b c', 'c']));
    expect(normalisePhrase('शिव  थापा')).toBe('शिव थापा');
  });

  it('finds a denylisted phrase in text or attributes, by digest only', () => {
    const [message] = check('<p>Built for the Acme Field Programme team.</p>', denylist);
    expect(message).toMatch(/^a denylisted phrase appears \(digest [0-9a-f]{12}…\)$/);
    expect(message).not.toContain('Acme');
    expect(check('<img src="/x.png" alt="Acme field programme visit">', denylist)).toHaveLength(1);
  });

  it('checks nothing without a pepper, and passes clean text', () => {
    expect(
      check('<p>Acme Field Programme</p>', { pepper: undefined, digests: denylist.digests }),
    ).toEqual([]);
    expect(check('<p>A livelihood-restoration survey.</p>', denylist)).toEqual([]);
  });
});
