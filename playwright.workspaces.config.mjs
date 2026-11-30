import { defineConfig } from '@playwright/test';
const runtime = process.env.WORKSPACE_BROWSER_ORIGIN ?? 'http://127.0.0.1:5191';
export default defineConfig({
  testDir: 'tests/workspaces',
  testMatch: '**/*.spec.mjs',
  workers: 1,
  timeout: 45000,
  outputDir: 'test-results/workspaces',
  use: { baseURL: runtime, browserName: 'chromium', trace: 'retain-on-failure' },
  webServer:
    process.env.WORKSPACE_EXTERNAL === '1'
      ? undefined
      : {
          command: 'node apps/marketing/server/index.mjs',
          url: runtime + '/api/health',
          reuseExistingServer: false,
          env: {
            APP_ENV: 'local',
            APP_ORIGIN: runtime,
            PORT: new URL(runtime).port,
            PORTAL_DATABASE_URL: process.env.WORKSPACE_TEST_DATABASE_URL,
            OIDC_ISSUER: 'https://identity.example.test',
            OIDC_CLIENT_ID: 'test',
            OIDC_CLIENT_SECRET: 'test',
          },
        },
});
