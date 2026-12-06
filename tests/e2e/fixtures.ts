import { test as base, type Page } from '@playwright/test';

export { expect } from '@playwright/test';

/**
 * What the browser refuses under the site's Content Security Policy on `page`, from now on.
 * Chromium reports each refusal on the console, with or without JavaScript, across navigations.
 */
export function cspViolations(page: Page): string[] {
  const violations: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && message.text().includes('Content Security Policy')) {
      violations.push(`${page.url()}: ${message.text()}`);
    }
  });
  return violations;
}

/**
 * Playwright's `test`, failing any test in which the browser refused a script, style, font or
 * image under the Content Security Policy: what the build hashed and what the pages run agree.
 */
export const test = base.extend<{ contentSecurityPolicy: undefined }>({
  contentSecurityPolicy: [
    async ({ page }, use, testInfo) => {
      const violations = cspViolations(page);
      await use(undefined);
      if (violations.length > 0 && testInfo.status === testInfo.expectedStatus) {
        throw new Error(`Content Security Policy violations:\n${violations.join('\n')}`);
      }
    },
    { auto: true },
  ],
});
