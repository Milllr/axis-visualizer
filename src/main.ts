import type { Place, Take } from './trick/take.ts';
import { openBakery } from './show/bakery.ts';
import { STOPS, advance } from './show/clock.ts';
import { type Pane, type Player, isGone, isStacked, placed, recast, resize } from './show/layout.ts';
import { linkTo, showFrom } from './show/link.ts';
import { type Change, type Show, join, onStage, orbit, straighten, titleOf, zoom } from './show/show.ts';
import { openTripod } from './show/tripod.ts';
import { type Page, openPage } from './page/page.ts';
import './look/tokens.css';
import './page/page.css';
import { screenFor } from './world/screen.ts';
import { shoot } from './world/shots.ts';

const SLOWEST = 1 / 20;
const AT_ONCE = 1;
const REST = 250;
const LETTERS = 10_000;
const PLACES = ['snow', 'trampoline'] as const;
type Trouble = 'none' | 'loading' | 'drawing';
const EXCUSES: Readonly<Record<Trouble, Parameters<Page['excuse']>>> = {
  none: [''],
  loading: ['the skier did not load.', 'try again'],
  drawing: ['this browser cannot draw in 3d. try another one, or turn on hardware acceleration.'],
};

const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const linked = (): Show => {
  const show = showFrom(location.hash);
  return still && show.playing ? { ...show, playing: false, moment: STOPS.air } : show;
};

let show = linked();
let players: Player[] = [];
let last = 0;
let awake = false;
let held = false;
let ready = false;
let touched = false;
let broken: Trouble = 'none';
let resting = 0;
const places = new Map<Place, 'asked' | 'dressed' | 'missing'>();
const tripod = openTripod();

const wake = (): void => {
  if (awake || !players.length) return;
  awake = true;
  last = 0;
  requestAnimationFrame(step);
};

const dress = (place: Place): void => {
  if (places.has(place)) return;
  places.set(place, 'asked');
  screen.dress(place);
};
const furnish = (): void => {
  const wanted = new Set(show.columns.map(({ place }) => place));
  for (const [place, state] of places) if (state === 'missing' && !wanted.has(place)) places.delete(place);
  wanted.forEach(dress);
  const missing = [...wanted].some((place) => places.get(place) === 'missing');
  page.excuse(...EXCUSES[broken === 'none' && missing ? 'loading' : broken]);
};

const settle = (): void => {
  history.replaceState(null, '', linkTo(show));
  bakery.take(join(show).columns.at(-1)!);
};

const paneNow = (): Pane => {
  const { width, height } = page.canvas.getBoundingClientRect();
  return { width, height, dense: devicePixelRatio };
};

const refresh = (): void => {
  const stacked = isStacked(paneNow());
  players = recast(players, onStage(show), show, stacked);
  page.show(show, players, stacked);
  tripod.aim({ ...show.view, wide: show.shot === 'wide' ? 1 : 0, up: show.choosing ? 1 : 0 });
  document.title = titleOf(show);
  furnish();
  clearTimeout(resting);
  resting = window.setTimeout(settle, REST);
  wake();
};
const act = (change: Change): void => {
  const next = change(show);
  if (next === show) return;
  show = next;
  if (!players.length) return;
  refresh();
  if (!ready || touched) return;
  touched = true;
  PLACES.forEach(dress);
};

const page = openPage(
  document.body,
  show,
  act,
  {
    turn: (across, up) => {
      held = true;
      act(orbit(across, up));
    },
    glide: (across, up) => {
      held = false;
      act(orbit(across, up));
    },
    zoom: (by) => act(zoom(by)),
    straighten: () => act(straighten),
  },
  wake,
);

const fail = (trouble: Trouble, reason: unknown): void => {
  console.error(reason);
  if (broken !== 'drawing') broken = trouble;
  furnish();
};
const bakery = openBakery(wake, (reason) => fail('loading', reason));
const screen = screenFor((answer) => {
  if ('failed' in answer) fail(answer.failed, answer.reason);
  else if ('missing' in answer) {
    console.error(answer.reason);
    places.set(answer.missing, 'missing');
    furnish();
  } else {
    places.set(answer.dressed, 'dressed');
    if (!ready && show.columns.every(({ place }) => places.get(place) === 'dressed')) {
      ready = true;
      page.canvas.dataset['ready'] = '';
    }
    wake();
  }
});

const draw = (now: number): boolean => {
  const seconds = last ? Math.min(SLOWEST, (now - last) / 1000) : 0;
  last = now;
  const pane = paneNow();
  const stacked = isStacked(pane);

  for (const player of players) {
    const take = bakery.take(player.column);
    if (take && (!ready || places.get(take.place) === 'dressed')) player.take = take;
  }
  const opening = players.every(({ take, column }) => take || places.get(column.place) !== 'dressed');
  const eased = still || !ready ? AT_ONCE : seconds;
  const resizing = opening && resize(players, eased);
  const turning = tripod.follow(eased, held);
  if (players.some((player) => isGone(player, show))) {
    players = players.filter((player) => !isGone(player, show));
    page.show(show, players, stacked);
  }
  const longest = players.reduce<Take | undefined>((best, { take, share }) => (take && share.to && take.flight > (best?.flight ?? 0) ? take : best), undefined);
  const playing = ready && show.playing && longest;
  if (playing) show = { ...show, moment: advance(show.moment, seconds * show.pace, playing) };

  const plots = placed(players, pane, page.covers(), stacked);
  const swinging = tripod.aim(page.arrange(players, plots, stacked));
  const from = tripod.now();
  page.live(show, from.up, longest);
  screen.show(shoot(players, plots, pane, show, from), pane);

  return Boolean(playing) || resizing || turning || swinging;
};
const step = (now: number): void => {
  awake = draw(now);
  if (awake) requestAnimationFrame(step);
};

const styled = async (): Promise<void> => {
  const styles = document.querySelector<HTMLLinkElement>('link[rel=stylesheet]');
  if (styles && !styles.sheet) await new Promise((come) => styles.addEventListener('load', come));
};

const open = async (): Promise<void> => {
  for (const { place } of show.columns) dress(place);
  const letters = styled().then(() => document.fonts.load('1em Boldonse'));
  await Promise.allSettled([Promise.race([letters, new Promise((late) => setTimeout(late, LETTERS))])]);
  addEventListener('resize', refresh);
  addEventListener('hashchange', () => {
    show = linked();
    refresh();
  });
  refresh();
  draw(0);
  page.measure();
  draw(0);
  await screen.open(page.canvas);
  wake();
};

open().catch((error: unknown) => fail('drawing', error));
