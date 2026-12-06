// Every guard, in the order they run. guards/runner.ts runs them; /colophon lists them, so the
// page that says how the site is checked cannot drift from what is checked.

import { byteBudgets } from './src/byteBudgets.ts';
import { contentSecurity } from './src/contentSecurity.ts';
import { externalLinks } from './src/externalLinks.ts';
import { factIntegrity } from './src/factIntegrity.ts';
import { forbiddenContent } from './src/forbiddenContent.ts';
import { freshness } from './src/freshness.ts';
import { headingOutline } from './src/headingOutline.ts';
import { mediaAlt } from './src/mediaAlt.ts';
import { motionSafety } from './src/motionSafety.ts';
import { nakedMetrics } from './src/nakedMetrics.ts';
import { seoCompleteness } from './src/seoCompleteness.ts';
import { spelling } from './src/spelling.ts';
import { storeLinksLiveOnly } from './src/storeLinksLiveOnly.ts';
import { urlContract } from './src/urlContract.ts';
import { validHtml } from './src/validHtml.ts';
import type { Guard } from './types.ts';

export const GUARDS: readonly Guard[] = [
  factIntegrity,
  nakedMetrics,
  storeLinksLiveOnly,
  forbiddenContent,
  mediaAlt,
  headingOutline,
  externalLinks,
  spelling,
  motionSafety,
  seoCompleteness,
  freshness,
  urlContract,
  contentSecurity,
  byteBudgets,
  validHtml,
];
