import { defineConfig } from "@playwright/test";
export default defineConfig({testDir:"./tests/tenant-portal-browser",testMatch:"**/*.spec.mjs",fullyParallel:false,workers:1,reporter:"list",use:{browserName:"chromium"},timeout:30000});
