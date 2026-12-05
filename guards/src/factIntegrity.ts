import type { Fact } from '../../src/content/schemas.ts';
import { formatFactValue } from '../../src/lib/facts.ts';
import { hasNoteTokens } from '../../src/lib/notes.ts';
import { parse, tagOf } from '../lib/html.ts';
import type { Finding, Guard, Page } from '../types.ts';

/**
 * Checks one page: every `data-fact` is on a <data> element and names a verified fact, its value
 * and text are that fact's, and no note was left unnumbered (a page rendered outside Base.astro).
 */
export function checkFactIntegrity(page: Page, facts: ReadonlyMap<string, Fact>): Finding[] {
  const findings: Finding[] = [];
  const error = (message: string) => findings.push({ file: page.file, level: 'error', message });

  for (const element of parse(page.html).querySelectorAll('[data-fact]')) {
    const id = element.getAttribute('data-fact') ?? '';
    if (tagOf(element) !== 'data') {
      error(`data-fact="${id}" is on a <${tagOf(element)}>; facts render as <data> (<Metric>)`);
      continue;
    }
    const fact = facts.get(id);
    if (fact === undefined) {
      error(`data-fact="${id}": no such fact in src/content/facts.yaml`);
      continue;
    }
    if (fact.status !== 'verified') {
      error(`data-fact="${id}": the fact is pending evidence and must not render`);
      continue;
    }
    const value = element.getAttribute('value');
    if (value !== String(fact.value)) {
      error(`data-fact="${id}": value="${value ?? ''}" but the fact's value is ${fact.value}`);
    }
    const text = element.text.trim();
    const expected = formatFactValue(fact);
    if (text !== expected) {
      error(`data-fact="${id}": shows "${text}" but the fact reads "${expected}"`);
    }
  }

  if (hasNoteTokens(page.html)) {
    error('a note placeholder was never numbered: render the page inside Base.astro');
  }
  return findings;
}

export const factIntegrity: Guard = {
  name: 'factIntegrity',
  description: 'Every rendered number is a verified fact, shown as its source says.',
  run: ({ pages, content }) => pages.flatMap((page) => checkFactIntegrity(page, content.facts)),
};
