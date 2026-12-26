import { type AddressInfo, createServer } from 'node:net';
import { defineConfig, devices } from '@playwright/test';

const freePort = (): Promise<string> =>
  new Promise((resolve) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => resolve(String(port)));
    });
  });
const port = Number((process.env['PORT'] ??= await freePort()));
const laptop = { viewport: { width: 1440, height: 900 } };
const chromium = [
  { name: 'laptop', use: { ...devices['Desktop Chrome'], channel: 'chromium', ...laptop } },
  { name: 'phone', use: { ...devices['Pixel 7'], channel: 'chromium' } },
];
const safari = [
  { name: 'mac', use: { ...devices['Desktop Safari'], ...laptop } },
  { name: 'iphone', use: devices['iPhone 15'] },
];

export default defineConfig({
  testDir: 'test/browser',
  fullyParallel: true,
  workers: process.platform === 'darwin' ? 2 : 4,
  reporter: 'line',
  timeout: 120_000,
  expect: { timeout: 10_000 },
  use: { baseURL: `http://127.0.0.1:${port}/` },
  projects: process.platform === 'darwin' ? [...chromium, ...safari] : chromium,
  webServer: { command: `vite preview --port ${port} --strictPort --host 127.0.0.1`, port },
});
