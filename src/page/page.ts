import { nextStop } from '../show/clock.ts';
import { type Covers, LOOKS_UP, type Player, type Plot } from '../show/layout.ts';
import { linkTo } from '../show/link.ts';
import { type Change, type Show, cancel, onStage, orbit, play, scrub, straighten, zoom } from '../show/show.ts';
import type { Summit } from '../show/tripod.ts';
import type { Take } from '../trick/take.ts';
import { bar } from './bar.ts';
import { type ColumnView, columnView } from './column.ts';
import { SKY, lockups, pastInitial, peakIn } from './fit.ts';
import { type Hands, feel } from './gestures.ts';
import { make, pin } from './make.ts';

const NUDGE = 1 / 60;
const NEARER = 1.15;
const ALONG: Readonly<Record<string, 1 | -1>> = { ArrowRight: 1, ArrowLeft: -1 };
const ON_THE_TRACK: typeof ALONG = { ...ALONG, ArrowUp: 1, ArrowDown: -1 };
const KEYS: Readonly<Record<string, Change>> = {
  '[': orbit(-15, 0),
  ']': orbit(15, 0),
  ArrowUp: orbit(0, 5),
  ArrowDown: orbit(0, -5),
  '+': zoom(NEARER),
  '=': zoom(NEARER),
  '-': zoom(1 / NEARER),
  Home: straighten,
};

export interface Page {
  readonly canvas: HTMLCanvasElement;
  readonly covers: () => Covers;
  readonly measure: () => void;
  readonly show: (show: Show, players: readonly Player[], stacked: boolean) => void;
  readonly arrange: (players: readonly Player[], plots: readonly Plot[], stacked: boolean) => Summit;
  readonly live: (now: Pick<Show, 'moment' | 'playing'>, up: number, longest: Take | undefined) => void;
  readonly excuse: (words: string, again?: string) => void;
}

export const openPage = (root: HTMLElement, first: Show, act: (change: Change) => void, hands: Hands, resized: () => void): Page => {
  const views = new Map<number, ColumnView>();
  const stage = make('main', { className: 'stage' });
  const canvas = make('canvas', { aria: { hidden: 'true' } });
  const tools = bar(act, () => new URL(linkTo(show), location.href).href);
  const strips = make('div', { className: 'strips' });
  const sorry = make('p', { className: 'sorry', role: 'alert' });
  const sheet = make('div', { className: 'sheet' }, sorry, strips, tools.node);
  const thanks = make('a', { className: 'thanks', href: 'https://github.com/Milllr/axis-visualizer#credits', textContent: '©swisstopo' });
  root.append(stage, canvas, thanks, sheet);

  let show = first;
  let titled = '';
  let summit: Summit = { peak: 0, clear: 0 };
  let covers: Covers = { sheet: 0, strips: new Map() };
  let tallest = 0;
  const measure = (): void => {
    const tall = (node: HTMLElement): number => node.getBoundingClientRect().height;
    covers = { sheet: tall(sheet), strips: new Map([...views].map(([id, { strip }]) => [id, tall(strip)])) };
  };
  const watch = new ResizeObserver(() => {
    measure();
    resized();
  });
  watch.observe(sheet);

  feel(stage, hands);
  stage.addEventListener('click', ({ target, detail }) => {
    if (show.choosing && detail < 2 && (target === stage || (target as Element).matches('.column, .choices'))) act(cancel);
  });
  root.addEventListener('click', ({ detail }) => {
    if (detail && document.activeElement instanceof HTMLButtonElement) document.activeElement.blur();
  });
  addEventListener('keydown', (event) => {
    const { key, target, repeat, ctrlKey, metaKey, altKey, shiftKey } = event;
    if (ctrlKey || metaKey || altKey) return;
    if (repeat && (key === 'Enter' || key === ' ')) {
      event.preventDefault();
      return;
    }
    if (key === 'Escape') act(cancel);
    const field = target instanceof HTMLInputElement && target.type;
    if (field === 'text' || (field === 'range' && key === 'Home')) return;
    const way = (field === 'range' ? ON_THE_TRACK : ALONG)[key];
    const change = way
      ? (before: Show) => scrub(shiftKey ? nextStop(before.moment, way) : before.moment + way * NUDGE)(before)
      : key === ' ' && !(target instanceof HTMLButtonElement)
        ? play
        : KEYS[key];
    if (change) {
      act(change);
      event.preventDefault();
    } else if (/^[a-z0-9]$/i.test(key)) views.get(show.choosing?.id ?? show.columns[0]!.id)?.type();
  });

  return {
    canvas,
    covers: () => covers,
    measure,
    show: (next, players, stacked) => {
      show = next;
      const seen = new Set(players.map(({ id }) => id));
      for (const [id, { sky, strip }] of views)
        if (!seen.has(id)) {
          sky.remove();
          strip.remove();
          views.delete(id);
        }
      const now = onStage(next);
      players.forEach(({ id, column }, i) => {
        const view = views.get(id) ?? columnView(column, act);
        if (!views.has(id)) {
          views.set(id, view);
          stage.insertBefore(view.sky, stage.children[i] ?? null);
          strips.insertBefore(view.strip, strips.children[i] ?? null);
          watch.observe(view.strip);
        }
        view.show(now.find((each) => each.id === id) ?? column, next.columns.find((each) => each.id === id) ?? column, next);
      });
      tools.show(next, stacked);
    },
    arrange: (players, plots, stacked) => {
      root.toggleAttribute('data-stacked', stacked);
      tallest = Math.max(show.choosing ? tallest : 0, ...covers.strips.values());
      if (tallest) pin(strips, { tall: `${tallest}px` });
      const shown = players.map(({ id }) => views.get(id)!);
      shown.forEach((view, i) => view.fill(plots[i]!));
      const wide = Math.max(...plots.map(({ area }) => area.width));
      const free = Math.max(...plots.map(({ area, covered }) => area.height - covered));
      const words = shown.map((view) => view.words());
      const wanted = [wide, free, ...players.map(({ id }, i) => `${id} ${words[i]!.join()}`)].join();
      if (wanted !== titled) {
        titled = wanted;
        const titles = lockups(words, SKY.wide * wide, SKY.tall * free);
        titles.forEach((lines, i) => shown[i]!.entitle(lines));
        summit = {
          peak: SKY.edge * free + Math.max(...titles.map(peakIn)),
          clear: Math.max(...titles.map((lines, i) => (plots[i]!.area.x ? 0 : pastInitial(lines.at(-1)!, wide)))),
        };
      }
      const { choosing } = show;
      const underChoices = choosing && (stacked || choosing.id === players[0]!.id);
      return underChoices ? { ...summit, peak: views.get(choosing.id)!.choicesEnd() - (LOOKS_UP * free) / 2 } : summit;
    },
    live: ({ moment, playing }, up, longest) => {
      pin(stage, { lift: `${(up * LOOKS_UP * (innerHeight - covers.sheet)) / 2}px` });
      tools.live(moment, longest);
      for (const view of views.values()) view.say(moment, playing);
    },
    excuse: (words, again) => {
      const said = [words, again].filter(Boolean).join(' ');
      if (sorry.textContent === said) return;
      sorry.replaceChildren(words, ...(again ? [' ', make('button', { type: 'button', textContent: again, onclick: () => location.reload() })] : []));
      if (said && !('ready' in canvas.dataset)) sheet.replaceChildren(sorry);
    },
  };
};
