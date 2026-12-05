import { describe, expect, it } from 'vitest';
import type { Fact } from '../../src/content/schemas.ts';
import { checkFactIntegrity } from '../../guards/src/factIntegrity.ts';
import { messages, page } from './guardFixtures.ts';

const facts = new Map<string, Fact>([
  [
    'commits',
    {
      status: 'verified',
      label: 'Commits',
      value: 3138,
      unit: 'count',
      display: 'floor',
      asOf: '2026-12-03',
      maxAgeDays: 30,
      source: { type: 'private-repo', label: 'A repository (private)', method: 'git rev-list' },
    },
  ],
  ['claim', { status: 'pending-evidence', label: 'A claim', note: 'Needs a source.' }],
]);
const check = (body: string) => messages(checkFactIntegrity(page(body), facts));

describe('factIntegrity', () => {
  it('passes a fact rendered as its source says', () => {
    expect(check('<p><data value="3138" data-fact="commits">3,100+</data> commits</p>')).toEqual(
      [],
    );
  });

  it('fails an unknown fact, a pending fact and a fact on the wrong element', () => {
    expect(check('<data value="1" data-fact="nope">1</data>')).toEqual([
      'data-fact="nope": no such fact in src/content/facts.yaml',
    ]);
    expect(check('<data value="1" data-fact="claim">1</data>')).toEqual([
      'data-fact="claim": the fact is pending evidence and must not render',
    ]);
    expect(check('<span data-fact="commits">3,100+</span>')).toEqual([
      'data-fact="commits" is on a <span>; facts render as <data> (<Metric>)',
    ]);
  });

  it('fails a value or text that differs from the fact', () => {
    expect(check('<data value="9999" data-fact="commits">9,999</data>')).toEqual([
      'data-fact="commits": value="9999" but the fact\'s value is 3138',
      'data-fact="commits": shows "9,999" but the fact reads "3,100+"',
    ]);
  });

  it('fails a note that was never numbered', () => {
    expect(check('<a href="#note-__note_0123abcd__">__note_0123abcd__</a>')).toEqual([
      'a note placeholder was never numbered: render the page inside Base.astro',
    ]);
  });
});
