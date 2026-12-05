import { parse, readableLines, tagOf, type HTMLElement } from '../lib/html.ts';
import type { Finding, Guard, Page } from '../types.ts';

/**
 * Counts that look like claims: a number with a percent sign or a measuring unit, or a number
 * (digits or a word) right before a metric noun. Rendered through <Metric>, a number sits inside
 * <data data-fact> and is never read here.
 */
const NUMBER = String.raw`(?<![\d.])(?:\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)(?![\d.]*\.\d)(?:\s?[KkMB])?\+?`;
const WORD_NUMBER = String.raw`\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|hundreds?|thousands?|millions?|dozens?)`;
const NOUN = String.raw`(?:commits?|downloads?|installs?|users?|modules?|stars?|forks?|tests?|lines?|apps?|guards?|goldens?|screenshots?|contributors?|releases?|versions?|registries|countries|reviews?|ratings?|crash(?:es)?)\b`;
const PATTERNS = [
  new RegExp(String.raw`${NUMBER}\s?%`, 'g'),
  new RegExp(String.raw`${NUMBER}\s?(?:ms|MB|KB|GB|seconds?)\b`, 'g'),
  new RegExp(String.raw`(?:${NUMBER}|${WORD_NUMBER})(?:\s[\w-]+)?[\s-]${NOUN}`, 'gi'),
];

/** Text that is not a claim of ours: code, facts already sourced, dates, marked exemptions. */
function isExempt(element: HTMLElement): boolean {
  const tag = tagOf(element);
  return (
    ['code', 'pre', 'kbd', 'samp', 'time', 'svg'].includes(tag) ||
    (tag === 'data' && element.hasAttribute('data-fact')) ||
    element.hasAttribute('data-metric-exempt')
  );
}

/** Home and the work pages carry the claims recruiters read: there a naked number fails. */
export function levelFor(route: string): 'error' | 'warning' {
  return route === '/' || route === '/work' || route.startsWith('/work/') ? 'error' : 'warning';
}

/** Checks one page for numbers that make a claim without a fact behind them. */
export function checkNakedMetrics(page: Page): Finding[] {
  const body = parse(page.html).querySelector('body');
  if (!body) return [];
  const findings: Finding[] = [];
  for (const line of readableLines(body, isExempt)) {
    for (const pattern of PATTERNS) {
      for (const [match] of line.matchAll(pattern)) {
        findings.push({
          file: page.file,
          level: levelFor(page.route),
          message: `"${match}" reads as a metric: render it with <Metric fact="…">, or mark quoted or specification text with data-metric-exempt`,
        });
      }
    }
  }
  return findings;
}

export const nakedMetrics: Guard = {
  name: 'nakedMetrics',
  description: 'No number makes a claim outside <Metric>.',
  run: ({ pages }) => pages.flatMap(checkNakedMetrics),
};
