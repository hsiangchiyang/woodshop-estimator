import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:3000'

export default defineConfig({
  testDir: './tests',
  testMatch: '*.browser.ts',
  webServer: { command: 'npm run dev -- --host 127.0.0.1 --port 3000 --strictPort', url: baseURL },
  use: {
    baseURL,
    launchOptions: { executablePath: process.env.BROWSER_EXECUTABLE },
  },
})
