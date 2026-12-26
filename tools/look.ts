import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const SIZES = {
  '4k': { width: 2560, height: 1440, dense: 1.5 },
  laptop: { width: 1440, height: 900, dense: 1 },
  phone: { width: 412, height: 915, dense: 2.625 },
} as const;
type Size = keyof typeof SIZES;
const STATES: Readonly<Record<string, string>> = {
  opening: '#left-cork-720&left-bio-720&at=0.47',
  one: '#left-misty-540-safety&at=0.4',
  four: '#left-cork-720&left-bio-720&left-misty-540&left-rodeo-540&at=0.47',
  wide: '#left-double-cork-1080&at=1&shot=wide&show=axis+sequence',
  trampoline: '#left-backflip-on-trampoline&at=0.3',
  both: '#left-cork-720&left-cork-720-on-trampoline&at=0.47',
};
const OUT = 'shots';

const asked = process.argv.slice(2);
const sizes = Object.keys(SIZES).filter((size): size is Size => size in SIZES && (asked.includes(size) || !asked.some((word) => word in SIZES)));
const states = asked.filter((word) => !(word in SIZES));
if (states.some((state) => !state.startsWith('#') && !(state in STATES))) {
  console.error(`say one of: ${Object.keys(STATES).join(', ')}, or any link that starts with #. sizes: ${Object.keys(SIZES).join(', ')}`);
  process.exit(1);
}

mkdirSync(OUT, { recursive: true });
const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ channel: 'chromium' });
const shoot = async (state: string, size: Size): Promise<void> => {
  const { width, height, dense } = SIZES[size];
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dense, hasTouch: size === 'phone', isMobile: size === 'phone' });
  page.on('console', (message) => message.type() !== 'debug' && console.error(message.text()));
  page.on('pageerror', (error) => console.error(error));
  await page.goto(`${server.resolvedUrls!.local[0]}${STATES[state] ?? state}`);
  await page.waitForSelector('canvas[data-ready]');
  await page.waitForTimeout(600);
  const path = `${OUT}/${state.replace(/\W+/g, ' ').trim().replaceAll(' ', '-')}-${size}.jpg`;
  await page.screenshot({ path, type: 'jpeg', quality: 90 });
  await page.close();
  console.log(path);
};
try {
  await Promise.all((states.length ? states : Object.keys(STATES)).map((state) => Promise.all(sizes.map((size) => shoot(state, size)))));
} finally {
  await browser.close();
  await server.close();
}
