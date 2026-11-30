import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import express from 'express';

const password = process.env.SEGREGATE_E2E_PASSWORD;
if (!password) throw new Error('Run the browser fixture through the Playwright configuration.');
const host = '127.0.0.1';
const webPort = 4178;
const apiPort = 4179;
const project = 'segregate-local-e2e';
const owner = 'owner@example.test';
const store = mkdtempSync(join(tmpdir(), 'segregate-e2e-'));
process.on('exit', () => rmSync(store, { recursive: true, force: true }));
process.on('SIGTERM', () => process.exit(0));
Object.assign(process.env, {
  NODE_ENV: 'production',
  APP_HOST: host,
  APP_PORT: String(apiPort),
  VITE_FIREBASE_PROJECT_ID: project,
  VITE_ENABLE_DEMO_WORKSPACES: 'false',
  ADMIN_EMAIL: owner,
  MUNICIPAL_STORE_PATH: join(store, 'municipal.json'),
  SEGREGATE_DATA_DIR: store,
  GEMINI_API_KEY: '',
  ENABLE_MOCK_CLASSIFY: 'false',
});

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const googleCerts = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const originalFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  if (String(input) === googleCerts) {
    return Promise.resolve(Response.json({ 'local-e2e': publicKey.export({ type: 'spki', format: 'pem' }) }));
  }
  return originalFetch(input, init);
};

const { municipalAdministration } = await import('../../src/core/services/MunicipalAdministrationService');
await import('../../server');
municipalAdministration.registerStaffUser({
  displayName: 'Municipal Test Admin',
  email: 'municipal@example.test',
  role: 'MUNICIPAL_ADMIN',
  isSimulated: true,
}, owner, 'Local browser fixture');
municipalAdministration.registerStaffUser({
  displayName: 'Ward 1 Test Officer',
  email: 'ward@example.test',
  role: 'WARD_OFFICER',
  assignedWardNumbers: [1],
  isSimulated: true,
}, owner, 'Local browser fixture');

const login = express();
login.use(express.json({ limit: '2kb' }));
login.post('/', (req, res) => {
  const { username, password: suppliedPassword } = req.body ?? {};
  if (!['citizen', 'municipal', 'ward'].includes(username) || suppliedPassword !== password) {
    res.status(401).json({ error: 'Invalid test credentials' });
    return;
  }
  const email = `${username}@example.test`;
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const message = [
    encode({ alg: 'RS256', kid: 'local-e2e' }),
    encode({ sub: username, aud: project, iss: `https://securetoken.google.com/${project}`, email, email_verified: true, auth_time: now, exp: now + 300 }),
  ].join('.');
  const token = `${message}.${sign('RSA-SHA256', Buffer.from(message), privateKey).toString('base64url')}`;
  res.json({ username, email, token });
});

const fixtureAuth = fileURLToPath(new URL('./fixture-auth.ts', import.meta.url));
const server = await createServer({
  plugins: [{
    name: 'segregate-test-auth',
    enforce: 'pre',
    resolveId(source) {
      return source.endsWith('/lib/firebase/auth') ? fixtureAuth : null;
    },
    configureServer(vite) {
      vite.middlewares.use('/__test/login', (req, res, next) =>
        login(req as express.Request, res as express.Response, next)
      );
    },
  }],
  server: {
    host,
    port: webPort,
    strictPort: true,
    headers: { 'Content-Security-Policy': "connect-src 'self' ws://127.0.0.1:4178" },
    proxy: { '/api': `http://${host}:${apiPort}` },
  },
});
await server.listen();
