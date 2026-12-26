import { clamp, wrapped } from '../math.ts';
import { COUNTS, FAMILIES, GRABS, type Grab, type Trick, type Wish, change, degrees, kindOf, mostCorks, say, short, splits, usual } from '../trick/language.ts';
import type { Place } from '../trick/take.ts';
import { FIRST, LAST } from './clock.ts';

export interface Column {
  readonly id: number;
  readonly trick: Trick;
  readonly place: Place;
}

export const PACES = [1, 0.5, 0.25, 0.1] as const;
export type Pace = (typeof PACES)[number];
export const LAYERS = ['axis', 'sweep', 'path', 'sequence'] as const;
export type Layer = (typeof LAYERS)[number];
export type Shot = 'tight' | 'wide';
export type Topic = 'family' | 'degrees' | 'split' | 'grab';

export interface View {
  readonly yaw: number;
  readonly pitch: number;
  readonly zoom: number;
}

export interface Choosing {
  readonly id: number;
  readonly topic: Topic;
  readonly trying: Trick | null;
}

export interface Show {
  readonly columns: readonly Column[];
  readonly moment: number;
  readonly playing: boolean;
  readonly pace: Pace;
  readonly shot: Shot;
  readonly view: View;
  readonly layers: readonly Layer[];
  readonly choosing: Choosing | null;
}

export type Change = (show: Show) => Show;

export const MOST_COLUMNS = 4;
export const MOST_ROWS = 2;
const LOWEST = -14;
const HIGHEST = 80;
const ZOOMS = [0.45, 3] as const;

export const VIEWS: Readonly<Record<Shot, View>> = {
  tight: { yaw: 18, pitch: 11, zoom: 1 },
  wide: { yaw: 18, pitch: 7, zoom: 1 },
};

export const OPENING: Show = {
  columns: [
    { id: 0, trick: usual('cork'), place: 'snow' },
    { id: 1, trick: change(usual('bio'), { total: 720 }), place: 'snow' },
  ],
  moment: -0.9,
  playing: true,
  pace: 0.5,
  shot: 'tight',
  view: VIEWS.tight,
  layers: ['axis', 'sweep'],
  choosing: null,
};

export const turned = (view: View, across: number, up: number): View => ({
  ...view,
  yaw: wrapped(view.yaw + across),
  pitch: clamp(view.pitch + up, LOWEST, HIGHEST),
});
export const zoomed = (view: View, by: number): View => ({ ...view, zoom: clamp(view.zoom * by, ...ZOOMS) });

export const orbit =
  (across: number, up: number): Change =>
  (show) => ({ ...show, view: turned(show.view, across, up) });
export const zoom =
  (by: number): Change =>
  (show) => ({ ...show, view: zoomed(show.view, by) });
export const straighten: Change = (show) => ({ ...show, view: VIEWS[show.shot] });
export const reshoot: Change = (show) => {
  const shot = show.shot === 'tight' ? 'wide' : 'tight';
  return { ...show, shot, view: VIEWS[shot] };
};

export const scrub =
  (moment: number): Change =>
  (show) => ({ ...show, moment: clamp(moment, FIRST, LAST), playing: false });
export const play: Change = (show) => ({ ...show, playing: !show.playing });
export const slower: Change = (show) => ({ ...show, pace: PACES[(PACES.indexOf(show.pace) + 1) % PACES.length]! });
export const toggle =
  (layer: Layer): Change =>
  (show) => ({ ...show, layers: LAYERS.filter((each) => (each === layer) !== show.layers.includes(each)) });

const edit =
  (id: number, with_: (column: Column) => Column): Change =>
  (show) => ({ ...show, columns: show.columns.map((column) => (column.id === id ? with_(column) : column)), choosing: null });
export const retrick = (id: number, wish: Wish): Change => edit(id, (column) => ({ ...column, trick: change(column.trick, wish) }));
export const move = (id: number): Change => edit(id, (column) => ({ ...column, place: column.place === 'snow' ? 'trampoline' : 'snow' }));

const opened = (id: number, topic: Topic): Choosing => ({ id, topic, trying: null });
export const choose =
  (id: number, topic: Topic): Change =>
  (show) => ({ ...show, choosing: show.choosing?.id === id && show.choosing.topic === topic ? null : opened(id, topic) });
export const attempt =
  (trying: Trick | null): Change =>
  (show) => {
    const { choosing } = show;
    return !choosing || choosing.trying === trying ? show : { ...show, choosing: { ...choosing, trying } };
  };
export const pick = (id: number, trick: Trick): Change => edit(id, (column) => ({ ...column, trick }));
export const cancel: Change = (show) => ({ ...show, choosing: null });

const NEXT = ['misty', 'rodeo', 'flatspin', 'cork', 'bio'] as const;
export const join: Change = (show) => {
  if (show.columns.length === MOST_COLUMNS) return show;
  const { trick, place } = show.columns.at(-1)!;
  const family = NEXT.find((each) => show.columns.every((column) => column.trick.family !== each))!;
  const id = 1 + Math.max(...show.columns.map((column) => column.id));
  return { ...show, columns: [...show.columns, { id, trick: change(trick, { family }), place }], choosing: opened(id, 'family') };
};
export const leave =
  (id: number): Change =>
  (show) => (show.columns.length === 1 ? show : { ...show, columns: show.columns.filter((column) => column.id !== id), choosing: null });

export const onStage = ({ columns, choosing }: Show): readonly Column[] =>
  choosing?.trying ? columns.map((column) => (column.id === choosing.id ? { ...column, trick: choosing.trying! } : column)) : columns;
export const titleOf = ({ columns }: Show): string => columns.map(({ trick }) => say(trick)).join(' next to ');

const LEAST_TOTAL: Readonly<Record<number, number>> = { 2: 1080, 3: 1440 };
export const recount = (trick: Trick): Wish => {
  const { counted, totals, usual: plain } = kindOf(trick.family);
  const count = (trick.corks.length % COUNTS.length) + 1;
  if (counted === 'flips') return { total: count * 360 };
  const total = Math.min(Math.max(degrees(trick), LEAST_TOTAL[count] ?? 0), totals.at(-1)!);
  return count > 1 && mostCorks(trick.family, total) >= count ? { total, count } : { total: Math.min(total, plain), count: 1 };
};

export interface Choice {
  readonly said: string;
  readonly trick: Trick;
  readonly on: boolean;
}

export const splitOf = (corks: readonly number[]): string => corks.map(short).join(' + ');
type Offer = (said: string, wish: Wish, on: boolean) => Choice;
const OFFERS: Readonly<Record<Topic, (trick: Trick, offer: Offer) => Choice[]>> = {
  family: (trick, offer) => FAMILIES.map((family) => offer(kindOf(family).name, { family }, family === trick.family)),
  degrees: (trick, offer) => kindOf(trick.family).totals.map((total) => offer(String(total), { total }, total === degrees(trick))),
  split: (trick, offer) =>
    splits(degrees(trick), trick.corks.length).map((corks) => offer(splitOf(corks), { corks }, splitOf(corks) === splitOf(trick.corks))),
  grab: (trick, offer) => [
    ...(Object.keys(GRABS) as Grab[]).map((grab) => offer(GRABS[grab], { grab }, grab === trick.grab)),
    ...(trick.grab === 'none' ? [] : [offer('lead hand', { lead: !trick.lead }, trick.lead)]),
  ],
};
export const choicesOf = (trick: Trick, topic: Topic): Choice[] =>
  OFFERS[topic](trick, (said, wish, on) => ({ said, trick: change(trick, wish), on }));
