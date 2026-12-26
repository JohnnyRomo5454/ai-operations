import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  expect: { timeout: 12_000 },
  fullyParallel: true,
  workers: process.env['CI'] ? 2 : undefined,
  retries: process.env['CI'] ? 1 : 0,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:4181', trace: 'retain-on-failure' },
  webServer: { command: 'node node_modules/vite/bin/vite.js preview apps/web --port 4181 --strictPort', url: 'http://localhost:4181', reuseExistingServer: false },
  projects: [
    { name: 'computer', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } }, testIgnore: /phone\.spec/ }, // It has the tests of the server too: they set their own sizes.
    { name: 'phone', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } }, testMatch: /(phone|every-screen)\.spec/ },
  ],
});
