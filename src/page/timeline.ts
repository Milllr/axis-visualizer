import { mix } from '../math.ts';
import type { Phase } from '../trick/coach.ts';
import { jumpOf } from '../trick/jump.ts';
import { type Take, centreAt } from '../trick/take.ts';
import { FIRST, LANDING, LAST, PHASES, STOPS, momentOf, phaseAt, secondsOf } from '../show/clock.ts';
import { type Change, scrub } from '../show/show.ts';
import { label, make, pin } from './make.ts';

const SVG = 'http://www.w3.org/2000/svg';
const POINTS = 160;
const WIDE = 1000;
const TALL = 100;
const ROOF = 10;
const FLOOR = 62;
const STEPS = 2000;
const APART = 8;

const draw = (name: string): SVGPathElement => {
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('class', name);
  return path;
};

const sketch = (name: string, ...paths: readonly SVGPathElement[]): SVGSVGElement => {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', name);
  svg.setAttribute('viewBox', `0 0 ${WIDE} ${TALL}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  label(svg, { hidden: 'true' });
  svg.append(...paths);
  return svg;
};

export interface Timeline {
  readonly node: HTMLElement;
  readonly live: (moment: number, take: Take | undefined) => void;
}

export const timeline = (act: (change: Change) => void): Timeline => {
  const ground = draw('ground');
  const ahead = draw('ahead');
  const behind = draw('behind');
  const picture = sketch('whole', ground, ahead);
  const played = sketch('played', behind);
  const range = make('input', { type: 'range', min: '0', max: String(STEPS), step: '1', disabled: true, aria: { label: 'moment' } });
  const dot = make('span', { className: 'dot' });
  const stops = PHASES.map((phase) => make('button', { type: 'button', textContent: phase, onclick: () => act(scrub(STOPS[phase])) }));
  const words = make('div', { className: 'stops' }, ...stops);
  const track = make('div', { className: 'track' }, picture, played, dot, range);
  const node = make('div', { className: 'timeline' }, track, words);

  let shown: Take | undefined;
  let heights: readonly number[] = [];
  let phase: Phase | undefined;
  const length = (): number => shown!.flight + LAST - LANDING - FIRST;
  const shareOf = (moment: number): number => (secondsOf(shown!, moment) - FIRST) / length();

  range.addEventListener('input', () => act(scrub(momentOf(shown!, mix(FIRST, FIRST + length(), Number(range.value) / STEPS)))));

  const settle = (): void => {
    const room = words.clientWidth;
    const half = stops.map((stop) => stop.offsetWidth / 2);
    const at = PHASES.map((each) => shareOf(STOPS[each]) * room);
    for (let i = 1; i < at.length; i++) at[i] = Math.max(at[i]!, at[i - 1]! + half[i - 1]! + half[i]! + APART);
    at.forEach((x, i) => pin(stops[i]!, { x: `${x}px` }));
  };
  new ResizeObserver(() => shown && settle()).observe(words);

  const trace = (take: Take): void => {
    shown = take;
    range.disabled = false;
    const { ground: snowAt } = jumpOf(take.table);
    const centres = Array.from({ length: POINTS + 1 }, (_, i) => centreAt(take, mix(FIRST, FIRST + length(), i / POINTS)));
    const under = centres.map(([, , z]) => (take.place === 'snow' ? snowAt(z).height : 0));
    const falls = (i: number): number => mix(under[0]!, under[POINTS]!, i / POINTS);
    const path = centres.map(([, y], i) => y - falls(i));
    const snow = under.map((height, i) => height - falls(i));
    const [low, high] = [Math.min(...snow), Math.max(...path)];
    const down = (height: number): number => mix(FLOOR, ROOF, (height - low) / (high - low));
    heights = path.map(down);
    const line = (values: readonly number[]): string => values.map((y, i) => `${i ? 'L' : 'M'}${((i / POINTS) * WIDE).toFixed(1)} ${y.toFixed(2)}`).join('');
    ground.setAttribute('d', `${line(snow.map(down))}V${TALL}H0Z`);
    ahead.setAttribute('d', line(heights));
    behind.setAttribute('d', line(heights));
    settle();
  };

  return {
    node,
    live: (moment, take) => {
      if (take && take !== shown) trace(take);
      if (!shown) return;
      const share = shareOf(moment);
      const at = Math.min(share * POINTS, POINTS - 1e-6);
      const i = Math.floor(at);
      pin(node, { at: share.toFixed(5), up: (mix(heights[i]!, heights[i + 1]!, at - i) / TALL).toFixed(4) });
      range.value = String(Math.round(share * STEPS));
      const now = phaseAt(moment);
      if (now === phase) return;
      phase = now;
      label(range, { valuetext: now });
      stops.forEach((stop, k) => stop.toggleAttribute('data-on', PHASES[k] === now));
    },
  };
};
