// Run locally: npm test   ·   Against the live site: BASE_URL=https://<user>.github.io/study-agent/ npm test
const { defineConfig } = require('@playwright/test');
const BASE_URL = process.env.BASE_URL || 'http://localhost:8080/';
module.exports = defineConfig({
  testDir: 'tests',
  timeout: 30000,
  reporter: 'list',
  use: { baseURL: BASE_URL, viewport: { width: 1280, height: 900 } },
  projects: [
    { name: 'desktop', use: { browserName: 'chromium' } },
    { name: 'phone', use: { browserName: 'chromium', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
  ],
  webServer: process.env.BASE_URL ? undefined : { command: 'python3 tools/serve.py 8080', url: BASE_URL, reuseExistingServer: true },
});
