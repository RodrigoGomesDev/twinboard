import { defineConfig, devices } from '@playwright/test';

const PORT = 4319;

// Runs against the production build served by `vite preview`, at the same /twinboard/ base as GitHub Pages.
// Locally, PW_CHANNEL=chrome uses the installed Chrome instead of downloading Chromium.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}/twinboard/`,
    locale: 'en-US',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], ...(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}) } }],
  webServer: {
    command: `npm run build && npx vite preview apps/web --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/twinboard/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
