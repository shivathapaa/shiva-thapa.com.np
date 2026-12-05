import { ancestors, parse, readableLines, tagOf, type HTMLElement } from '../lib/html.ts';
import type { Finding, Guard, Page } from '../types.ts';

/**
 * The site is written in American English. Each rule finds a British
 * spelling and gives the American one. The lists are explicit stems, never bare endings: "four",
 * "hour", "advertise" and "analyses" (a plural in both) are never flagged.
 */
interface Rule {
  readonly pattern: RegExp;
  readonly american: (match: RegExpExecArray) => string;
}

const words = (list: readonly string[]) => list.join('|');

/** color, behavior, favorite, neighborhood… */
const OUR = words([
  'arm',
  'behavi',
  'clam',
  'col',
  'endeav',
  'fav',
  'flav',
  'harb',
  'hon',
  'hum',
  'lab',
  'neighb',
  'od',
  'parl',
  'rig',
  'rum',
  'sav',
  'savi',
  'splend',
  'tum',
  'val',
  'vap',
  'vig',
]);

/** organize, optimization, serializer… */
const ISE = words([
  'apolog',
  'author',
  'capital',
  'categor',
  'central',
  'character',
  'container',
  'critic',
  'custom',
  'deserial',
  'digit',
  'emphas',
  'final',
  'general',
  'global',
  'harmon',
  'initial',
  'international',
  'item',
  'legal',
  'local',
  'material',
  'maxim',
  'memor',
  'minim',
  'mobil',
  'modern',
  'modular',
  'monet',
  'normal',
  'optim',
  'organ',
  'parameter',
  'personal',
  'priorit',
  'real',
  'recogn',
  'sanit',
  'serial',
  'special',
  'stabil',
  'standard',
  'summar',
  'symbol',
  'synchron',
  'token',
  'util',
  'virtual',
  'visual',
]);

/** traveled, modeling, labeled, canceled… (a double l before -ed, -ing, -er). */
const DOUBLED_L = words([
  'bevel',
  'cancel',
  'channel',
  'counsel',
  'dial',
  'duel',
  'fuel',
  'funnel',
  'jewel',
  'label',
  'level',
  'marshal',
  'marvel',
  'model',
  'panel',
  'pedal',
  'quarrel',
  'rival',
  'signal',
  'spiral',
  'swivel',
  'total',
  'travel',
  'tunnel',
]);

/** center, meter, fiber… */
const RE = words([
  'calib',
  'cent',
  'centimet',
  'fib',
  'kilomet',
  'lit',
  'lust',
  'met',
  'millimet',
  'somb',
  'spect',
  'theat',
]);

/** One-off words: British form (any listed ending) → American form. */
const EXACT: Readonly<Record<string, string>> = {
  acknowledgement: 'acknowledgment',
  acknowledgements: 'acknowledgments',
  ageing: 'aging',
  aluminium: 'aluminum',
  analogue: 'analog',
  artefact: 'artifact',
  artefacts: 'artifacts',
  catalogue: 'catalog',
  catalogued: 'cataloged',
  catalogues: 'catalogs',
  cheque: 'check',
  cosy: 'cozy',
  defence: 'defense',
  enrol: 'enroll',
  enrolment: 'enrollment',
  enrols: 'enrolls',
  fulfil: 'fulfill',
  fulfilment: 'fulfillment',
  fulfils: 'fulfills',
  grey: 'gray',
  greyed: 'grayed',
  instalment: 'installment',
  jewellery: 'jewelry',
  judgement: 'judgment',
  judgements: 'judgments',
  learnt: 'learned',
  licence: 'license',
  licences: 'licenses',
  manoeuvre: 'maneuver',
  maths: 'math',
  mould: 'mold',
  offence: 'offense',
  practise: 'practice',
  practised: 'practiced',
  practising: 'practicing',
  pretence: 'pretense',
  programme: 'program',
  programmes: 'programs',
  sceptical: 'skeptical',
  skilful: 'skillful',
  speciality: 'specialty',
  tyre: 'tire',
  whilst: 'while',
  wilful: 'willful',
};

export const RULES: readonly Rule[] = [
  {
    pattern: new RegExp(
      String.raw`\b(${OUR})our(s|ed|ing|ful|fully|able|ably|ite|ites|al|ally|less|hood|hoods|er|ers)?\b`,
      'gi',
    ),
    american: ([, stem, ending = '']) => `${stem}or${ending}`,
  },
  {
    pattern: new RegExp(String.raw`\b(${ISE})is(e|es|ed|ing|ation|ations|er|ers|able)\b`, 'gi'),
    american: ([, stem, ending]) => `${stem}iz${ending}`,
  },
  {
    // "analyses" is left alone: it is also the plural of "analysis".
    pattern: /\b(ana|cata|para)ly(se|sed|sing|ser|sers)\b/gi,
    american: ([, stem, ending = '']) => `${stem}ly${ending.replace(/^s/, 'z')}`,
  },
  {
    pattern: new RegExp(String.raw`\b(${DOUBLED_L})l(ed|ing|er|ers|ous)\b`, 'gi'),
    american: ([, stem, ending]) => `${stem}${ending}`,
  },
  {
    pattern: new RegExp(String.raw`\b(${RE})re(s|d)?\b`, 'gi'),
    american: ([, stem, ending = '']) => `${stem}er${ending === 'd' ? 'ed' : ending}`,
  },
  {
    pattern: /\bcentring\b/gi,
    american: () => 'centering',
  },
  {
    pattern: new RegExp(String.raw`\b(${Object.keys(EXACT).join('|')})\b`, 'gi'),
    american: ([match]) => EXACT[match.toLowerCase()] ?? match,
  },
];

/** The British spellings in `text`, each with its American form. */
export function britishSpellings(text: string): { british: string; american: string }[] {
  const found: { index: number; british: string; american: string }[] = [];
  for (const { pattern, american } of RULES) {
    for (const match of text.matchAll(pattern)) {
      const british = match[0];
      const suggestion = american(match).toLowerCase();
      const cased = /^[A-Z]/.test(british)
        ? `${suggestion.charAt(0).toUpperCase()}${suggestion.slice(1)}`
        : suggestion;
      found.push({ index: match.index, british, american: cased });
    }
  }
  return found
    .sort((a, b) => a.index - b.index)
    .map(({ british, american }) => ({ british, american }));
}

/** Text that is not our prose: code, and anything marked as another language or variety. */
function isExempt(element: HTMLElement): boolean {
  const lang = element.getAttribute('lang')?.toLowerCase();
  return (
    ['code', 'pre', 'kbd', 'samp', 'svg', 'math'].includes(tagOf(element)) ||
    (lang !== undefined && lang !== 'en' && lang !== 'en-us')
  );
}

/** Checks one page's text, title, description and alt text for British spellings. */
export function checkSpelling(page: Page): Finding[] {
  const root = parse(page.html);
  const body = root.querySelector('body');
  const texts = [
    root.querySelector('title')?.text ?? '',
    root.querySelector('meta[name="description"]')?.getAttribute('content') ?? '',
    ...(body ? readableLines(body, isExempt) : []),
    ...root
      .querySelectorAll('img[alt]')
      .filter((image) => ![image, ...ancestors(image)].some(isExempt))
      .map((image) => image.getAttribute('alt') ?? ''),
  ];
  return texts.flatMap((text) =>
    britishSpellings(text).map(({ british, american }) => ({
      file: page.file,
      level: 'error' as const,
      message: `"${british}" is British spelling: write "${american}" (the site is in American English), or mark quoted text with lang="en-GB"`,
    })),
  );
}

export const spelling: Guard = {
  name: 'spelling',
  description: 'The site is written in American English.',
  run: ({ pages }) => pages.flatMap(checkSpelling),
};
