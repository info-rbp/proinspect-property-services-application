import {defineConfig,devices} from '@playwright/test';
export default defineConfig({testDir:'tests/onboarding-browser',workers:1,fullyParallel:false,timeout:120000,use:{...devices['Desktop Chrome'],trace:'retain-on-failure',screenshot:'only-on-failure'},reporter:[['list'],['json',{outputFile:'artifacts/onboarding-browser.json'}]]});
