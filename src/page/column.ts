import { HOLDS, lessonOf } from '../trick/coach.ts';
import { COUNTS, GRABS, type Trick, degrees, kindOf, say, splits } from '../trick/language.ts';
import { phaseAt } from '../show/clock.ts';
import type { Plot } from '../show/layout.ts';
import { type Change, type Choosing, type Column, type Show, type Topic, choose, leave, move, recount, retrick, splitOf } from '../show/show.ts';
import { choicesView } from './choices.ts';
import { type Line, SKY, gapUnder } from './fit.ts';
import { label, make, pin, write } from './make.ts';

interface Slot {
  readonly name: string;
  readonly word: (column: Column) => string | null;
  readonly tap: Topic | ((column: Column) => Change);
}

const SLOTS: readonly Slot[] = [
  {
    name: 'takeoff',
    word: ({ trick }) => (trick.switch ? 'switch' : 'forward'),
    tap: ({ id, trick }) => retrick(id, { switch: !trick.switch }),
  },
  {
    name: 'spin to the',
    word: ({ trick }) => (kindOf(trick.family).sided ? trick.side : null),
    tap: ({ id, trick }) => retrick(id, { side: trick.side === 'left' ? 'right' : 'left' }),
  },
  {
    name: 'how many',
    word: ({ trick }) => (trick.family === 'spin' ? null : COUNTS[trick.corks.length - 1]!),
    tap: ({ id, trick }) => retrick(id, recount(trick)),
  },
  { name: 'trick', word: ({ trick }) => kindOf(trick.family).name, tap: 'family' },
  {
    name: 'degrees',
    word: ({ trick }) => (kindOf(trick.family).counted === 'degrees' ? String(degrees(trick)) : null),
    tap: 'degrees',
  },
  {
    name: 'split',
    word: ({ trick }) => (kindOf(trick.family).counted === 'degrees' && splits(degrees(trick), trick.corks.length).length > 1 ? splitOf(trick.corks) : null),
    tap: 'split',
  },
  {
    name: 'grab',
    word: ({ trick }) => `${trick.lead ? 'lead ' : ''}${GRABS[trick.grab]}`,
    tap: 'grab',
  },
  { name: 'on', word: ({ place }) => place, tap: ({ id }) => move(id) },
];

const SIDES = /\b(left|right)\b/;
const sided = (words: string): (Node | string)[] => words.split(SIDES).map((part) => (SIDES.test(part) ? make('span', { className: part }, part) : part));

const skyLines = (trick: Trick): string[] => {
  const { counted, name } = kindOf(trick.family);
  const count = trick.corks.length > 1 ? COUNTS[trick.corks.length - 1]! : '';
  if (trick.family === 'spin') return [String(degrees(trick))];
  if (counted === 'flips') return count ? [count, name] : name.split(' ');
  return [`${count} ${name}`.trim(), String(degrees(trick))];
};

export interface ColumnView {
  readonly sky: HTMLElement;
  readonly strip: HTMLElement;
  readonly show: (now: Column, chosen: Column, show: Show) => void;
  readonly words: () => readonly string[];
  readonly entitle: (lines: readonly Line[]) => void;
  readonly fill: (plot: Plot) => void;
  readonly say: (moment: number, playing: boolean) => void;
  readonly choicesEnd: () => number;
  readonly type: () => void;
}

export const columnView = (column: Column, act: (change: Change) => void): ColumnView => {
  const { id } = column;
  let now = column;
  let kept = column;
  let asked: Choosing | undefined;
  let filled = '';
  let title = '';

  const slots = SLOTS.map((slot) => {
    const { tap } = slot;
    const answer = typeof tap === 'string' ? ({ detail }: MouseEvent) => detail < 2 && act(choose(id, tap)) : () => act(tap(now));
    return { slot, button: make('button', { type: 'button', onclick: answer }) };
  });
  const away = make('button', { type: 'button', className: 'away', onclick: () => act(leave(id)) });
  const cue = make('p', { className: 'cue' });
  const strip = make('section', { className: 'strip' }, make('div', { className: 'slots' }, ...slots.flatMap(({ button }) => [button, ' ']), away), cue);

  const name = make('h2');
  const choices = choicesView(id, act);
  const sky = make('section', { className: 'column' }, name, choices.node);

  const entitle = (lines: readonly Line[]): void => {
    const said = lines.map(({ words }) => words).join('\n');
    if (title !== said) {
      title = said;
      const topics: Topic[] = lines.length > 1 && kindOf(kept.trick.family).counted === 'degrees' ? ['family', 'degrees'] : ['family', 'family'];
      name.replaceChildren(
        ...lines.map(({ words }, i) => make('button', { type: 'button', tabIndex: -1, textContent: words, onclick: () => act(choose(id, topics[i]!)) })),
      );
    }
    lines.forEach((line, i) =>
      pin(name.children[i] as HTMLElement, {
        size: `${line.size}px`,
        tall: line.above + line.below,
        drop: (line.above - line.below) / 2 - 0.56,
        under: `${gapUnder(line, lines[i + 1])}px`,
      }),
    );
  };

  return {
    sky,
    strip,
    entitle,
    words: () => skyLines(kept.trick),
    show: (next, chosen, { columns, choosing }) => {
      now = next;
      kept = chosen;
      asked = choosing?.id === id ? choosing : undefined;
      choices.show(chosen, asked);
      sky.toggleAttribute('data-choosing', Boolean(asked));
      for (const { slot, button } of slots) {
        const word = slot.word(next);
        button.hidden = word === null;
        write(button, word ?? '');
        button.className = SIDES.test(word ?? '') ? word! : '';
        label(button, { label: `${slot.name} ${word}` });
        if (typeof slot.tap === 'string') label(button, { expanded: String(asked?.topic === slot.tap) });
      }
      const said = say(next.trick);
      label(strip, { label: said });
      label(away, { label: `remove ${said}` });
      away.hidden = columns.length === 1;
    },
    fill: ({ area: { x, y, width, height }, settled, covered }) => {
      const wanted = [x, y, width, height, settled, covered].join();
      if (wanted === filled) return;
      filled = wanted;
      const free = height - covered;
      for (const node of [sky, strip]) pin(node, { x: `${x}px`, y: `${y}px`, w: `${width}px`, h: `${height}px` });
      pin(sky, { edge: `${free * SKY.edge}px`, clear: `${free}px` });
      pin(strip, { top: `${y + free}px`, settled: `${settled}px` });
      strip.toggleAttribute('data-squeezed', free < 0 || width < 1);
      choices.fill(width, free);
    },
    say: (moment, playing) => {
      const lesson = lessonOf(now.trick);
      const phase = phaseAt(moment);
      const [lead, words] =
        asked?.topic === 'grab' ? [GRABS[now.trick.grab], HOLDS[now.place][now.trick.grab]] : playing || asked ? ['', lesson.is] : [phase, lesson[phase]];
      const all = `${lead} ${words}`.trim();
      if (cue.textContent !== all) cue.replaceChildren(...(lead ? [make('b', {}, lead), ' '] : []), ...sided(words));
    },
    choicesEnd: choices.end,
    type: choices.type,
  };
};
