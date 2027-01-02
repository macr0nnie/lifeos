import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

export const BACKUP_STATUS_DIR = join(tmpdir(), 'lifeos-e2e-backup-status');
const DATABASE_URL = process.env.E2E_DATABASE_URL ?? 'postgres://lifeos:lifeos@localhost:5432/lifeos_e2e';
const env = { DATABASE_URL, BACKUP_STATUS_DIR, WEB_ORIGIN: 'http://localhost:3000', RP_ID: 'localhost', API_URL: 'http://localhost:4000', UPLOAD_DIR: join(tmpdir(), 'lifeos-e2e-uploads'), CONNECTIONS_KEY: Buffer.alloc(32, 7).toString('base64'), SECRETS_DIR: join(tmpdir(), 'lifeos-e2e-secrets'), CONNECTION_SYNC: 'off', OBSIDIAN_VAULT_PATH: join(tmpdir(), 'lifeos-e2e-vault'), PROJECT_FILES_PATH: join(tmpdir(), 'lifeos-e2e-project-files') };

export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/reset-db.ts',
  workers: 1,
  use: {
    baseURL: 'http://localhost:3000',
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  // E2E_RUNNING: test the LifeOS that already answers there, such as the finished Docker images.
  webServer: process.env.E2E_RUNNING ? undefined : [
    { command: 'node ../api/dist/main.js', url: 'http://localhost:4000/api/v1/health', env, reuseExistingServer: false },
    { command: 'pnpm start', url: 'http://localhost:3000/login', env, reuseExistingServer: false },
  ],
});
