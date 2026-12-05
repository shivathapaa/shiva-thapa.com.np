import { describe, expect, it } from 'vitest';
import { britishSpellings, checkSpelling } from '../../guards/src/spelling.ts';
import { page } from './guardFixtures.ts';

const american = (text: string) =>
  britishSpellings(text).map(({ british, american }) => `${british}→${american}`);

describe('britishSpellings', () => {
  it.each([
    ['The colours of the room', 'colours→colors'],
    ['Behavioural tests', 'Behavioural→Behavioral'],
    ['my favourite part', 'favourite→favorite'],
    ['the neighbourhood', 'neighbourhood→neighborhood'],
    ['Organisation', 'Organisation→Organization'],
    ['it was optimised', 'optimised→optimized'],
    ['a tokeniser', 'tokeniser→tokenizer'],
    ['deserialising JSON', 'deserialising→deserializing'],
    ['we analysed it', 'analysed→analyzed'],
    ['paralyse', 'paralyse→paralyze'],
    ['travelling light', 'travelling→traveling'],
    ['a labelled axis', 'labelled→labeled'],
    ['cancelled builds', 'cancelled→canceled'],
    ['marvellous', 'marvellous→marvelous'],
    ['the centre', 'centre→center'],
    ['centred text', 'centred→centered'],
    ['five metres', 'metres→meters'],
    ['an Apache licence', 'licence→license'],
    ['the programme', 'programme→program'],
    ['a catalogue', 'catalogue→catalog'],
    ['metadata grey', 'grey→gray'],
    ['a judgement call', 'judgement→judgment'],
    ['whilst offline', 'whilst→while'],
    ['enrolment', 'enrolment→enrollment'],
  ])('flags %s', (text, expected) => {
    expect(american(text)).toEqual([expected]);
  });

  it.each([
    'four hours in our tour',
    'Color, behavior, favorite, neighborhood',
    'organize, optimized, tokenizer, analyzed',
    'two analyses of the data',
    'advertise, exercise, compromise, surprise, expertise, enterprise, otherwise',
    'organism, criticism, realistic, specialist, finalist, capitalism',
    'a licensed font; the license',
    'controlled, compelled, excelled, patrolled, cancellation',
    'genre, acre, massacre, mediocre, timbre',
    'glamour, contour, detour, flour, pour',
    'parameter, perimeter, diameter',
  ])('leaves alone %s', (text) => {
    expect(american(text)).toEqual([]);
  });

  it('reports every match, in order', () => {
    expect(american('Colour and behaviour, then colour again')).toEqual([
      'Colour→Color',
      'behaviour→behavior',
      'colour→color',
    ]);
  });
});

describe('checkSpelling', () => {
  const found = (body: string, head = '') =>
    checkSpelling(page(body, '/about', head)).map((finding) => finding.message.split('"')[1]);

  it('reads the text, the title, the description and alt text', () => {
    expect(
      found(
        '<p>The colour.</p><img src="a.png" alt="A grey cat">',
        '<meta name="description" content="My favourite apps">',
      ),
    ).toEqual(['favourite', 'colour', 'grey']);
    expect(
      checkSpelling({
        file: 'x.html',
        route: '/x',
        html: '<html lang="en"><head><title>Behaviour</title></head><body></body></html>',
      })[0]?.message,
    ).toContain('"Behaviour" is British spelling: write "Behavior"');
  });

  it('skips code and text marked as another language or variety', () => {
    expect(
      found(
        [
          '<p>Set <code>colour</code> in the config.</p>',
          '<pre>val colour = 1</pre>',
          '<p><cite lang="en-GB">Organising a Kotlin catalogue</cite>, by someone else.</p>',
          '<p lang="ne">colour</p>',
          '<div lang="en-GB"><img src="a.png" alt="A grey cat"></div>',
          '<p lang="en-US">plain</p>',
        ].join(''),
      ),
    ).toEqual([]);
  });

  it('ignores attributes that are not text', () => {
    expect(found('<section aria-labelledby="colour"><h2 id="colour">Color</h2></section>')).toEqual(
      [],
    );
  });

  it('is an error', () => {
    expect(checkSpelling(page('<p>colour</p>'))[0]?.level).toBe('error');
  });
});
