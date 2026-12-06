import { HtmlValidate, type ConfigData } from 'html-validate';
import { parse } from '../lib/html.ts';
import type { Finding, Guard, Page } from '../types.ts';

/**
 * The built HTML conforms: content models, attributes, ARIA and the rest of html-validate's
 * recommended rules, with three left to other checks:
 *
 * - no-trailing-whitespace: the indentation is Astro's output, kept as written because
 *   `compressHTML` is off (astro.config.ts says why);
 * - no-redundant-role: `role="list"` on a list styled without markers is deliberate, since Safari
 *   drops its list semantics otherwise (reset.css);
 * - unique-landmark: axe's landmark-unique checks the landmarks a reader can reach, at runtime,
 *   where it can tell that the header's navigation and the menu's never show together.
 *
 * Expressive Code's code blocks are its own markup (lines as <div> inside <code>, its copy button,
 * the stylesheet it links in <body>), so findings inside them are left to it.
 */
export const CONFIG: ConfigData = {
  root: true,
  extends: ['html-validate:recommended'],
  rules: {
    'no-trailing-whitespace': 'off',
    'no-redundant-role': 'off',
    'unique-landmark': 'off',
  },
};

const validator = new HtmlValidate(CONFIG);

/** The source ranges of Expressive Code's blocks in `html`. */
function vendorRanges(html: string): (readonly [number, number])[] {
  return parse(html)
    .querySelectorAll('.expressive-code')
    .map((block) => block.range);
}

/** Where `page` does not conform. */
export async function checkHtml(page: Page): Promise<Finding[]> {
  const report = await validator.validateString(page.html, page.file);
  const vendor = vendorRanges(page.html);
  return report.results
    .flatMap((result) => result.messages)
    .filter(
      (message) => !vendor.some(([start, end]) => message.offset >= start && message.offset < end),
    )
    .map((message) => ({
      file: page.file,
      level: message.severity === 2 ? 'error' : 'warning',
      message: `line ${message.line}: ${message.message} (${message.ruleId})`,
    }));
}

export const validHtml: Guard = {
  name: 'validHtml',
  description:
    'The HTML conforms to html-validate’s recommended rules: content models, attributes, and ARIA.',
  async run({ pages }) {
    return (await Promise.all(pages.map(checkHtml))).flat();
  },
};
