import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { transform } from 'lightningcss';
import { Visitor, parseSync } from 'vite';

const TOKENS = 'src/look/tokens.css';
const UNITS = new Set(['px', 'rem', 'cm', 'mm', 'in', 'pt', 'pc', 'q']);
const LOOK_FREE = /^(test|tools)\/|\.config\.ts$/;

const RAW = /#[0-9a-f]{3,8}\b|\b(?:rgb|hsl|hwb|lab|lch|oklab|oklch)a?\(|\b\d*\.?\d+(?:px|ms|rem)\b/i;
const KEY =
  /AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{36}|github_pat_\w{60,}|npm_[A-Za-z0-9]{36}|sk-[A-Za-z0-9_-]{32,}|sk_live_\w{20,}|AIza[\w-]{35}|xox[abprs]-[\w-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY/;
const PERSONAL = /[\w.+-]+@[\w-]+\.[a-z]{2,}\b|[\\/]Users[\\/]\w+/i;

const tokens = readFileSync(TOKENS, 'utf8');
const failures: string[] = [];
const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' }).split('\0').filter(existsSync);

type Rule = (file: string, text: string, fail: (why: string) => void) => void;

const script: Rule = (file, text, fail) => {
  const { program, comments, errors } = parseSync(file, text);
  for (const { message } of errors) fail(message);
  for (const { start } of comments) fail(`comment on line ${text.slice(0, start).split('\n').length}`);
  if (LOOK_FREE.test(file)) return;
  const look = (value: string): void => {
    if (RAW.test(value)) fail(`raw value ${value.slice(0, 40)}`);
  };
  new Visitor({
    Literal: ({ value }) => {
      if (typeof value === 'string') look(value);
    },
    TemplateElement: ({ value }) => look(value.raw),
  }).visit(program);
};

const style: Rule = (file, text, fail) => {
  if (text.includes('/*')) fail('comment');
  if (file === TOKENS) return;
  transform({
    filename: file,
    code: Buffer.from(text),
    visitor: {
      Color: (color) => {
        const clear = typeof color === 'object' && (color.type === 'currentcolor' || ('alpha' in color && color.alpha === 0));
        if (!clear) fail(`raw colour ${JSON.stringify(color)}`);
      },
      Length: ({ unit, value }) => {
        if (value !== 0 && UNITS.has(unit)) fail(`raw length ${value}${unit}`);
      },
      Time: ({ type, value }) => {
        if (value !== 0) fail(`raw duration ${value} ${type}`);
      },
    },
  });
};

const slashes: Rule = (_, text, fail) => {
  if (/\/\/|\/\*/.test(text)) fail('comment');
};
const markup: Rule = (_, text, fail) => {
  if (/<!--|<!(?!doctype)/i.test(text)) fail('comment');
  if (/<style|\sstyle=|<script(?![^>]*\ssrc=)/i.test(text)) fail('inline style or script');
  for (const [colour] of text.matchAll(/#[0-9a-f]{6}\b/gi)) if (!tokens.includes(colour)) fail(`${colour} is not in ${TOKENS}`);
};
const lines: Rule = (_, text, fail) => {
  if (/(^|\s)#/.test(text)) fail('comment');
};
const prose: Rule = (_, text, fail) => {
  if (text.includes('<!--')) fail('comment');
};

const RULES: Readonly<Record<string, Rule>> = {
  '': lines,
  '.ts': script,
  '.css': style,
  '.glsl': slashes,
  '.vert': slashes,
  '.frag': slashes,
  '.html': markup,
  '.svg': markup,
  '.yaml': lines,
  '.yml': lines,
  '.md': prose,
  '.txt': () => {},
  '.json': (_, text) => void JSON.parse(text),
};
const DRAWN = new Set(['.woff2', '.bin', '.avif', '.png', '.jpg']);

for (const file of files) {
  const fail = (why: string): void => void failures.push(`${file}: ${why}`);
  const text = readFileSync(file, 'utf8');
  if (KEY.test(text)) fail('looks like a key');
  if (DRAWN.has(extname(file))) continue;
  if (PERSONAL.test(text)) fail('looks like somebody\'s address or folder');
  (RULES[extname(file)] ?? (() => fail('no rule for this kind of file')))(file, text, fail);
}

if (failures.length) {
  console.error(failures.join('\n'));
  process.exitCode = 1;
}
