import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { parse } from 'node-html-parser';
import type { Finding, Guard, Page } from '../types.ts';

/**
 * Motion only for readers who have not asked for less, and only of the cheap, calm kinds: every
 * animation, transition and smooth scroll in the built CSS sits under
 * `prefers-reduced-motion: no-preference`, as does the view-transition opt-in, and keyframes move
 * nothing but transform, opacity and clip-path.
 *
 * Expressive Code's styles (the `vendor` layer) are exempt: they are not ours to write, so the
 * motion layer switches their transitions off for reduced motion and Save-Data instead, and the
 * end-to-end tests check at runtime that nothing animates then.
 */

/** A condition that admits motion: a media query on prefers-reduced-motion: no-preference. */
const NO_PREFERENCE = /prefers-reduced-motion\s*:\s*no-preference/;

/** Declarations that make something move. */
const MOVING = /^(?:animation|animation-name|transition|transition-property|scroll-behavior)$/;

/** Values that move nothing. */
const STILL = /^(?:none|initial|unset|revert|revert-layer|auto|0s?|0ms|all 0s)$/;

/** What keyframes may change. */
const KEYFRAME_PROPERTIES = new Set(['transform', 'opacity', 'clip-path']);

interface Block {
  readonly prelude: string;
}

/** Calls `onDeclaration` for each declaration, with the blocks it is nested in, outermost first. */
function walk(
  css: string,
  onDeclaration: (property: string, value: string, blocks: readonly Block[]) => void,
  onAtRule: (prelude: string, blocks: readonly Block[]) => void,
): void {
  const blocks: Block[] = [];
  let buffer = '';
  const flush = () => {
    const text = buffer.trim();
    buffer = '';
    const colon = text.indexOf(':');
    if (text === '' || colon < 0 || text.startsWith('@')) return;
    onDeclaration(text.slice(0, colon).trim().toLowerCase(), text.slice(colon + 1).trim(), blocks);
  };
  for (let at = 0; at < css.length; at += 1) {
    const char = css[at];
    if (char === '/' && css[at + 1] === '*') {
      const end = css.indexOf('*/', at + 2);
      at = end < 0 ? css.length : end + 1;
    } else if (char === '"' || char === "'") {
      let end = at + 1;
      while (end < css.length && css[end] !== char) end += css[end] === '\\' ? 2 : 1;
      buffer += css.slice(at, end + 1);
      at = end;
    } else if (char === '{') {
      const prelude = buffer.trim();
      buffer = '';
      if (prelude.startsWith('@')) onAtRule(prelude, blocks);
      blocks.push({ prelude });
    } else if (char === '}') {
      flush();
      blocks.pop();
    } else if (char === ';') {
      flush();
    } else {
      buffer += char;
    }
  }
}

const atRule = (block: Block, name: string) => block.prelude.toLowerCase().startsWith(`@${name}`);

const inVendorLayer = (blocks: readonly Block[]) =>
  blocks.some((block) => /^@layer\s+vendor\b/i.test(block.prelude));

const admitsMotion = (blocks: readonly Block[]) =>
  blocks.some((block) => atRule(block, 'media') && NO_PREFERENCE.test(block.prelude));

/** Checks one stylesheet, named `file` in the findings. */
export function checkMotionCss(css: string, file: string): Finding[] {
  const findings: Finding[] = [];
  // Once each: a keyframes block may change the same property at every step.
  const error = (message: string) => {
    if (!findings.some((finding) => finding.message === message)) {
      findings.push({ file, level: 'error', message });
    }
  };
  walk(
    css,
    (property, value, blocks) => {
      if (inVendorLayer(blocks)) return;
      const keyframes = blocks.find((block) => atRule(block, 'keyframes'));
      if (keyframes) {
        if (!KEYFRAME_PROPERTIES.has(property)) {
          error(
            `${keyframes.prelude} changes ${property}: animate only transform, opacity and clip-path`,
          );
        }
        return;
      }
      if (!MOVING.test(property) || STILL.test(value.toLowerCase())) return;
      if (property === 'scroll-behavior' && value.toLowerCase() !== 'smooth') return;
      if (!admitsMotion(blocks)) {
        const rule = blocks.at(-1)?.prelude ?? '(top level)';
        error(
          `"${property}: ${value}" in ${rule.slice(0, 80)} is not under prefers-reduced-motion: no-preference`,
        );
      }
    },
    (prelude, blocks) => {
      if (/^@view-transition\b/i.test(prelude) && !admitsMotion(blocks)) {
        error('@view-transition is not under prefers-reduced-motion: no-preference');
      }
    },
  );
  return findings;
}

/** The `<style>` blocks of a page, which Astro inlines when a stylesheet is small. */
export function inlineStyles(page: Page): string[] {
  return parse(page.html)
    .querySelectorAll('style')
    .map((style) => style.textContent);
}

async function cssFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true, recursive: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.css'))
    .map((entry) => path.join(entry.parentPath, entry.name));
}

export const motionSafety: Guard = {
  name: 'motionSafety',
  description:
    'Animations, transitions and view transitions only under prefers-reduced-motion: no-preference; keyframes move only transform, opacity and clip-path.',
  async run({ distDir, pages }) {
    const findings: Finding[] = [];
    for (const file of await cssFiles(distDir)) {
      findings.push(...checkMotionCss(await readFile(file, 'utf8'), path.relative(distDir, file)));
    }
    // Inline blocks repeat across pages: check each one once, against the first page it is on.
    const seen = new Set<string>();
    for (const page of pages) {
      for (const css of inlineStyles(page)) {
        if (seen.has(css)) continue;
        seen.add(css);
        findings.push(...checkMotionCss(css, page.file));
      }
    }
    return findings;
  },
};
