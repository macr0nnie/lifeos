import {defineConfig} from '@playwright/test';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
// Explicitly opt in; fixture must never point at a live database.
if(!process.env.E2E_DATABASE_URL?.includes('127.0.0.1:15439/lifeos_google_login_test'))throw Error('Use the isolated Google fixture DB');
export const BACKUP_STATUS_DIR=join(tmpdir(),'lifeos-google-e2e-backup-status');
const env={DATABASE_URL:process.env.E2E_DATABASE_URL,WEB_ORIGIN:'https://localhost:13501',RP_ID:'localhost',API_URL:'http://localhost:14501',DEPLOYMENT_MODE:'hosted',SETUP_KEY:'ABCDEFGHJKLMNPQRSTUV',GOOGLE_LOGIN_CLIENT_ID:'fake-browser-client',GOOGLE_LOGIN_CLIENT_SECRET:'fake-browser-secret',CONNECTION_SYNC:'off',PRICE_CHECKS:'off',UPLOAD_DIR:join(tmpdir(),'lifeos-google-e2e-uploads'),BACKUP_STATUS_DIR,CONNECTIONS_KEY:Buffer.alloc(32,7).toString('base64')};
export default defineConfig({testDir:'e2e',testMatch:'google-account.spec.ts',workers:1,globalSetup:'./e2e/google-reset-db.ts',use:{baseURL:'https://localhost:13501',ignoreHTTPSErrors:true,launchOptions:{executablePath:process.env.CHROMIUM_PATH}},webServer:[
 {command:'node --require ./e2e/mock-google-provider.cjs ../api/dist/main.js',url:'http://localhost:14501/api/v1/health',env:{...env,PORT:'14501'},reuseExistingServer:false},
 {command:'pnpm exec next start -p 13502',url:'http://localhost:13502/login',env,reuseExistingServer:false},
 {command:'node e2e/google-test-proxy.cjs '+JSON.stringify(process.env.GOOGLE_TEST_TLS_KEY)+' '+JSON.stringify(process.env.GOOGLE_TEST_TLS_CERT),url:'https://localhost:13501/login',ignoreHTTPSErrors:true,reuseExistingServer:false},
]});
