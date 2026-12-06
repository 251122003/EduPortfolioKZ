import { defineConfig, devices } from '@playwright/test';

// Browser e2e tests (TR-08): `npm run test:e2e:web`. Vitest does not pick them up (vite.config.ts).
// Prerequisites that Playwright does not start: PostgreSQL, backend/.env, migrations and `npx prisma db seed`.
// Servers that are already running (npm run dev, npm run start:dev) are reused; otherwise they are started here.
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'npm --prefix backend run start',
      url: 'http://localhost:3000/api/health',
      reuseExistingServer: true,
      timeout: 120_000,
    },
    {
      command: 'npm run dev',
      url: 'http://localhost:5173',
      reuseExistingServer: true,
      timeout: 60_000,
    },
  ],
});
