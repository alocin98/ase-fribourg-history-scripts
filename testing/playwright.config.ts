import { defineConfig, devices } from '@playwright/test'

import { APP_URL } from './shared/env'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  webServer: process.env.SMOKE_START_FRONTEND
    ? {
        command: `npm run dev -- --host ${new URL(APP_URL).hostname} --port ${new URL(APP_URL).port} --strictPort`,
        cwd: '../webapp/frontend',
        url: APP_URL,
      }
    : undefined,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: APP_URL,
    locale: 'en-US',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})
