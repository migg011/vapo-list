import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './src/componentes/AplicacaoDeCompras/__tests__',
  testMatch: '**/*.e2e.ts',
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: 'http://127.0.0.1:8081',
    channel: 'chrome',
    serviceWorkers: 'block',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'npx --yes --prefer-offline firebase-tools emulators:start --only auth,firestore --project demo-vapolist',
      url: 'http://127.0.0.1:9099',
      timeout: 240_000,
      env: { JAVA_TOOL_OPTIONS: '-Duser.language=en -Duser.country=US' },
    },
    {
      command: 'npx --no-install vite --host 127.0.0.1 --port 8081 --strictPort --mode test',
      url: 'http://127.0.0.1:8081',
      env: {
        VITE_USAR_EMULADORES: 'true',
        GCLOUD_PROJECT: 'demo-vapolist',
        FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
        FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
        VITE_FIREBASE_API_KEY: 'chave-local-sem-acesso-a-producao',
        VITE_FIREBASE_AUTH_DOMAIN: 'demo-vapolist.firebaseapp.com',
        VITE_FIREBASE_PROJECT_ID: 'demo-vapolist',
        VITE_FIREBASE_STORAGE_BUCKET: 'demo-vapolist.appspot.com',
        VITE_FIREBASE_MESSAGING_SENDER_ID: '123456789',
        VITE_FIREBASE_APP_ID: '1:123456789:web:teste',
        VITE_RECAPTCHA_SITE_KEY: '',
      },
    },
  ],
});
