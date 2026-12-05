// Runs the site guards against the built site and prints the results the way
// Gradle prints tasks. Exits with code 1 when any guard reports an error.
// The YAML content is loaded and validated first: every content-aware guard needs it whole.
//
// Usage: node guards/runner.ts [--dist <dir>] [--only <guardName>]

import { existsSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { ContentError, loadContent, type SiteContent } from './lib/content.ts';
import { loadPages } from './lib/pages.ts';
import { externalLinks } from './src/externalLinks.ts';
import { factIntegrity } from './src/factIntegrity.ts';
import { forbiddenContent } from './src/forbiddenContent.ts';
import { headingOutline } from './src/headingOutline.ts';
import { mediaAlt } from './src/mediaAlt.ts';
import { nakedMetrics } from './src/nakedMetrics.ts';
import { storeLinksLiveOnly } from './src/storeLinksLiveOnly.ts';
import type { Guard } from './types.ts';

/** Every guard, in the order they run. */
const GUARDS: readonly Guard[] = [
  factIntegrity,
  nakedMetrics,
  storeLinksLiveOnly,
  forbiddenContent,
  mediaAlt,
  headingOutline,
  externalLinks,
];

const { values } = parseArgs({
  options: {
    dist: { type: 'string', default: 'dist' },
    only: { type: 'string' },
  },
});

const distDir = path.resolve(values.dist);
if (!existsSync(distDir)) {
  console.error(`> No build at ${values.dist}/. Run \`pnpm build\` first.`);
  process.exit(1);
}

const selected = values.only ? GUARDS.filter((guard) => guard.name === values.only) : GUARDS;
if (selected.length === 0) {
  console.error(
    `> Unknown guard: ${values.only}. Known: ${GUARDS.map((guard) => guard.name).join(', ')}`,
  );
  process.exit(1);
}

const started = performance.now();
let content: SiteContent;
try {
  content = loadContent(path.resolve(import.meta.dirname, '..'));
} catch (error) {
  if (!(error instanceof ContentError)) throw error;
  console.log('> Content FAILED');
  for (const problem of error.problems) console.log(`e: ${problem.file}: ${problem.message}`);
  console.log('');
  console.log('BUILD FAILED: fix the content before the guards can run');
  process.exit(1);
}
const pages = await loadPages(distDir);
let failed = 0;

for (const guard of selected) {
  const findings = await guard.run({ distDir, pages, content });
  const errors = findings.filter((finding) => finding.level === 'error');
  const warnings = findings.filter((finding) => finding.level === 'warning');
  const status = errors.length > 0 ? 'FAILED' : 'PASSED';
  console.log(`> Guard :${guard.name} ${status}`);
  for (const finding of [...errors, ...warnings]) {
    const prefix = finding.level === 'error' ? 'e' : 'w';
    const file = finding.origin === 'source' ? finding.file : `${values.dist}/${finding.file}`;
    console.log(`${prefix}: ${file}: ${finding.message}`);
  }
  if (errors.length > 0) failed += 1;
}

const seconds = ((performance.now() - started) / 1000).toFixed(1);
const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;
console.log('');
console.log(failed > 0 ? `BUILD FAILED in ${seconds}s` : `BUILD SUCCESSFUL in ${seconds}s`);
console.log(
  `${plural(selected.length, 'guard')}: ${selected.length - failed} passed, ${failed} failed; ${plural(pages.length, 'page')} checked`,
);
process.exitCode = failed > 0 ? 1 : 0;
