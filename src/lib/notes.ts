/**
 * Note numbering, after rendering. Astro renders a page's expressions in parallel once one of
 * them is async, so a counter incremented while rendering would number notes in completion
 * order, not reading order. Instead <Sidenote> and <Metric> write a placeholder token wherever
 * their number goes, and Base.astro numbers the tokens in document order once the page body is
 * rendered, then lists the facts the page cites in <Evidence>.
 *
 * A token is `__note_<key>__`, or `__note_<key>_fact_<id>__` for a fact's evidence note: letters,
 * digits, hyphens and underscores only, so HTML escaping leaves it intact in text and attributes.
 * Fact ids are kebab-case and cannot contain the underscore that ends a token.
 */

const TOKEN = /__note_([0-9a-f]{8})(?:_fact_([a-z0-9-]+))?__/g;
const DATA_FACT = /<data\b[^>]*\sdata-fact="([a-z0-9-]+)"/g;

/** A fresh key for one note. */
export function newNoteKey(): string {
  return crypto.randomUUID().replaceAll('-', '').slice(0, 8);
}

/** The placeholder for a note's number. `fact` ties an evidence note to the fact it cites. */
export function noteToken(key: string, fact?: string): string {
  if (!/^[0-9a-f]{8}$/.test(key)) throw new Error(`not a note key: ${key}`);
  if (fact !== undefined && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(fact)) {
    throw new Error(`not a fact id: ${fact}`);
  }
  return fact === undefined ? `__note_${key}__` : `__note_${key}_fact_${fact}__`;
}

/** A fact the page cites, with the numbers of the notes that cite it (none if `note={false}`). */
export interface CitedFact {
  readonly fact: string;
  readonly notes: readonly number[];
}

export interface NumberedPage {
  readonly html: string;
  /** Every fact rendered on the page, in order of first appearance. */
  readonly cited: readonly CitedFact[];
}

/**
 * Replaces every note token with its number, counting from 1 in order of first appearance, and
 * collects the facts the page renders (`<data data-fact>`) in the order they first appear.
 */
export function numberNotes(html: string): NumberedPage {
  const numbers = new Map<string, number>();
  const notesByFact = new Map<string, number[]>();
  for (const [, key = '', fact] of html.matchAll(TOKEN)) {
    if (numbers.has(key)) continue;
    const number = numbers.size + 1;
    numbers.set(key, number);
    if (fact !== undefined) notesByFact.set(fact, [...(notesByFact.get(fact) ?? []), number]);
  }

  const order: string[] = [];
  for (const [, fact = ''] of html.matchAll(DATA_FACT)) {
    if (!order.includes(fact)) order.push(fact);
  }
  for (const fact of notesByFact.keys()) {
    if (!order.includes(fact)) order.push(fact);
  }

  return {
    html: html.replaceAll(TOKEN, (_, key: string) => String(numbers.get(key))),
    cited: order.map((fact) => ({ fact, notes: notesByFact.get(fact) ?? [] })),
  };
}

/** True when `html` still holds a note token: a page rendered outside Base.astro. */
export function hasNoteTokens(html: string): boolean {
  return new RegExp(TOKEN.source).test(html);
}
