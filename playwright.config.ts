import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'
const root = 'http://127.0.0.1:5187'
const useChrome =
  process.platform === 'win32' && existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  reporter: 'list',
  timeout: 45000,
  use: { baseURL: root, channel: useChrome ? 'chrome' : undefined },
  webServer: {
    command: 'node server/entry.mjs --production',
    url: root,
    timeout: 60000,
    env: {
      DATA_DIR: '.local-e2e',
      PORT: '5187',
      HOST: '127.0.0.1',
      DATABASE_URL: '',
      SUPABASE_URL: '',
      SUPABASE_ANON_KEY: '',
      SUPABASE_SERVICE_ROLE_KEY: '',
      APP_BASE_URL: root,
      PUBLIC_INDEX: 'false',
    },
  },
})
