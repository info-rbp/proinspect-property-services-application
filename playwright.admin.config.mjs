import {defineConfig} from '@playwright/test';
export default defineConfig({testDir:'./apps/admin/tests',testMatch:'**/*.spec.mjs',use:{browserName:'chromium'},workers:1});
