import { defineConfig, devices } from '@playwright/test';

const phone = { viewport: { width: 440, height: 956 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 40_000,
  workers: 2,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: { launchOptions: { env: { ...process.env, LC_ALL: 'C.UTF-8' } as Record<string, string> }, serviceWorkers: 'block', baseURL: 'http://127.0.0.1:4173/lyrics/', locale: 'uk-UA' },
  webServer: { command: 'npm run build && npx vite preview --host 127.0.0.1 --port 4173 --strictPort', url: 'http://127.0.0.1:4173/lyrics/', reuseExistingServer: !process.env.CI, timeout: 120_000 },
  projects: [
    { name: 'chromium-desktop', use: { browserName: 'chromium', viewport: { width: 1920, height: 1080 } } },
    { name: 'chromium-phone', use: { browserName: 'chromium', ...phone } },
    // На сервері WebKit малює процесором: менший екран і більший запас часу.
    // WebKit від Playwright ставиться лише в CI; локально його замінює tests/webkit.
    ...(process.env.CI || process.env.WEBKIT
      ? [
          { name: 'webkit-desktop', timeout: 120_000, use: { ...devices['Desktop Safari'], deviceScaleFactor: 1, viewport: { width: 1280, height: 800 } } },
          { name: 'webkit-phone', timeout: 120_000, use: { browserName: 'webkit' as const, ...phone } },
        ]
      : []),
  ],
});
