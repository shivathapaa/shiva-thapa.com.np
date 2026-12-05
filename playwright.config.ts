import { defineConfig, devices } from '@playwright/test';

const port = 8787;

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
    { name: 'chromium', testDir: 'tests/e2e', use: { ...devices['Desktop Chrome'] } },
    // Visual baselines are taken on macOS for now (tests/visual/__screenshots__/darwin) and
    // checked by every local `pnpm verify`. Fonts render differently on Linux, so CI skips them.
    ...(process.env.CI
      ? []
      : [
          {
            name: 'visual',
            testDir: 'tests/visual',
            // Baselines are the still design: scroll-driven reveals would freeze half drawn.
            use: { ...devices['Desktop Chrome'], reducedMotion: 'reduce' as const },
          },
        ]),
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
