import {defineConfig} from '@playwright/test';
const origin='http://127.0.0.1:5193';
export default defineConfig({testDir:'tests/foundation',testMatch:'**/*.spec.mjs',timeout:45000,workers:1,
 use:{baseURL:origin,browserName:'chromium',trace:'off'},webServer:{command:'node scripts/development/cli.mjs serve',url:origin+'/api/health',env:{DEV_HTTP_PORT:'5193'},reuseExistingServer:false}});
