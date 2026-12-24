import { defineConfig, devices } from '@playwright/test';

// A second shop, with its own database and port, so a test never touches the one being shown to people.
const PORT = 8010;
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 4,
  timeout: 45_000,
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: 'retain-on-failure' },
  projects: [
    { name: 'computer', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] }, testMatch: 'buying.spec.ts' },
  ],
  webServer: {
    command: `cd ../services/api && uv run uvicorn --factory stagerush.main:serve --host 127.0.0.1 --port ${PORT}`,
    url: `http://127.0.0.1:${PORT}/readyz`,
    reuseExistingServer: false,
  },
});
