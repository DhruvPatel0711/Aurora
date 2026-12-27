import { defineConfig } from '@playwright/test'

// Tests the production build (what a user gets), not the dev server. Uses the Microsoft Edge that
// Windows already has, so no browser download is needed.
// backend/scripts/browser_tests.py picks a free port
const port = process.env.AURORA_WEB_PORT ?? 4173

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  workers: 3, // the default, one per two cores, was too much for a 16 GB computer: tests timed out
  globalSetup: './e2e/login.ts',
  use: { baseURL: `http://localhost:${port}`, channel: 'msedge', storageState: 'test-results/login.json' },
  webServer: { command: `npm run build && npx vite preview --port ${port} --strictPort`, url: `http://localhost:${port}`, reuseExistingServer: !process.env.AURORA_WEB_PORT, timeout: 180_000 },
})
