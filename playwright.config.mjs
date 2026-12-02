import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir:'./tests',testMatch:'**/*.spec.mjs',workers:1,timeout:45000,
  use:{...devices['iPhone 13'],browserName:'chromium',baseURL:'http://127.0.0.1:4178',trace:'retain-on-failure'},
  webServer:{command:'node tests/serve-demo.mjs',url:'http://127.0.0.1:4178/?demo',reuseExistingServer:false}
});
