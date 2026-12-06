import { defineConfig, devices } from '@playwright/test';

const port = 8787;

/** The specs each run by a project of their own, with the reader's setting that names them. */
const MODE_SPECS = ['**/reduced-motion.spec.ts', '**/no-javascript.spec.ts'];

export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: 'on-first-retry',
  },
  snapshotPathTemplate: '{testDir}/__screenshots__/{platform}/{testFilePath}/{arg}{ext}',
  expect: {
    toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: 'disabled', caret: 'hide' },
  },
  projects: [
    {
      name: 'chromium',
      testDir: 'tests/e2e',
      testIgnore: MODE_SPECS,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'reduced-motion',
      testDir: 'tests/e2e',
      testMatch: '**/reduced-motion.spec.ts',
      use: { ...devices['Desktop Chrome'], reducedMotion: 'reduce' },
    },
    {
      name: 'no-javascript',
      testDir: 'tests/e2e',
      testMatch: '**/no-javascript.spec.ts',
      use: { ...devices['Desktop Chrome'], javaScriptEnabled: false },
    },
    {
      // Baselines per platform (tests/visual/__screenshots__/<platform>): darwin from a
      // Mac, checked by every local run; linux from the Playwright Docker image
      // (`pnpm test:visual:docker`), which is where CI checks them, since fonts render
      // differently on each.
      name: 'visual',
      testDir: 'tests/visual',
      // Baselines are the still design: scroll-driven reveals would freeze half drawn.
      use: { ...devices['Desktop Chrome'], reducedMotion: 'reduce' },
    },
  ],
  webServer: {
    // Serves the built dist/ through the same Worker runtime as production, so
    // _headers, _redirects and the 404 page behave exactly as they will live.
    command: `wrangler dev --port ${port} --ip 127.0.0.1`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
