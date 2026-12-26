import { appendFileSync } from 'node:fs';
import { type Plugin, defineConfig } from 'vite';

const MOST_RULES = 80;
const WORKERS = /^assets\/(projector|oven)-/;

const keepForAYear = (): Plugin => ({
  name: 'keep-for-a-year',
  apply: 'build',
  writeBundle: ({ dir }, bundle) => {
    const files = Object.keys(bundle).filter((file) => file.startsWith('assets/'));
    if (files.length > MOST_RULES) throw new Error(`${files.length} files need a cache rule and the host takes 100`);
    appendFileSync(`${dir}/_headers`, files.map((file) => `\n/${file}\n  ! Cache-Control\n  Cache-Control: public, max-age=31536000, immutable\n`).join(''));
  },
});

const workersEarly = (): Plugin => ({
  name: 'workers-early',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler: (_, { path, bundle = {} }) =>
      path === '/index.html'
        ? Object.keys(bundle)
            .filter((file) => WORKERS.test(file))
            .map((file) => ({ tag: 'link', attrs: { rel: 'modulepreload', href: `/${file}` }, injectTo: 'head' }))
        : [],
  },
});

export default defineConfig({
  build: { assetsInlineLimit: 0, rolldownOptions: { input: ['index.html', '404.html'] } },
  plugins: [workersEarly(), keepForAYear()],
});
