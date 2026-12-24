import { defineConfig } from '@playwright/test';

const ci = Boolean(process.env.CI);

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: ci ? 2 : 4,
  timeout: 60_000,
  // Making photos takes a slow computer more than the usual five seconds.
  expect: { timeout: 10_000 },
  retries: ci ? 1 : 0,
  reporter: ci ? 'github' : 'list',
  use: { channel: 'chrome', trace: 'retain-on-failure' },
  projects: [
    { name: 'site', testIgnore: 'speed.spec.js' },
    // Shared build machines are too uneven to time anything on.
    ...(ci ? [] : [{ name: 'speed', testMatch: 'speed.spec.js', dependencies: ['site'] }]),
  ],
});
