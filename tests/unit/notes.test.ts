import { describe, expect, it } from 'vitest';
import { hasNoteTokens, newNoteKey, noteToken, numberNotes } from '../../src/lib/notes.ts';

const marker = (token: string) =>
  `<a id="note-${token}-reference" href="#note-${token}">${token}</a><span id="note-${token}">${token}</span>`;
const metric = (fact: string, token?: string) =>
  `<data value="1" data-fact="${fact}">1</data>${token ? marker(token) : ''}`;

describe('numberNotes', () => {
  it('numbers notes in document order, every occurrence of a token alike', () => {
    const a = noteToken('aaaaaaaa');
    const b = noteToken('bbbbbbbb', 'nadira-commits');
    const page = numberNotes(`<p>${marker(b)} then ${marker(a)}</p>`);
    expect(page.html).toBe(`<p>${marker('1')} then ${marker('2')}</p>`);
    expect(hasNoteTokens(page.html)).toBe(false);
  });

  it('lists cited facts in order of appearance, with their note numbers', () => {
    const page = numberNotes(
      [
        marker(noteToken('00000001')),
        metric('tallyo-gradle-modules'),
        metric('nadira-commits', noteToken('00000002', 'nadira-commits')),
        metric('nadira-commits', noteToken('00000003', 'nadira-commits')),
      ].join(''),
    );
    expect(page.cited).toEqual([
      { fact: 'tallyo-gradle-modules', notes: [] },
      { fact: 'nadira-commits', notes: [2, 3] },
    ]);
  });

  it('leaves a page without notes as it was', () => {
    expect(numberNotes('<p>Nothing to number.</p>')).toEqual({
      html: '<p>Nothing to number.</p>',
      cited: [],
    });
  });
});

describe('noteToken', () => {
  it('makes tokens that survive HTML escaping', () => {
    const token = noteToken(newNoteKey(), 'a-fact');
    expect(token).toMatch(/^__note_[0-9a-f]{8}_fact_a-fact__$/);
    expect(hasNoteTokens(`<a href="#note-${token}">`)).toBe(true);
  });

  it('rejects a malformed key or fact id', () => {
    expect(() => noteToken('xyz')).toThrow('not a note key');
    expect(() => noteToken('aaaaaaaa', 'Not_An_Id')).toThrow('not a fact id');
  });
});
