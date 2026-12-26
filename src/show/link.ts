import { clamp } from '../math.ts';
import { hear, say } from '../trick/language.ts';
import { FIRST, LAST } from './clock.ts';
import { type Column, LAYERS, MOST_COLUMNS, OPENING, PACES, type Show, VIEWS, turned, zoomed } from './show.ts';

const ELSEWHERE = 'on-trampoline';

const written = ({ trick, place }: Column): string => [...say(trick).split(' '), ...(place === 'trampoline' ? [ELSEWHERE] : [])].join('-');
const read = (words: string, id: number): Column[] => {
  const { trick } = hear(words.replace(ELSEWHERE, ''));
  return trick ? [{ id, trick, place: words.endsWith(ELSEWHERE) ? 'trampoline' : 'snow' }] : [];
};

export const linkTo = ({ columns, moment, playing, pace, shot, view, layers }: Show): string => {
  const plain = VIEWS[shot];
  const notes: [name: string, value: string, usual: string][] = [
    ['at', playing ? '' : moment.toFixed(3), ''],
    ['pace', String(pace), String(OPENING.pace)],
    ['shot', shot, OPENING.shot],
    ['turn', view.yaw.toFixed(0), plain.yaw.toFixed(0)],
    ['tilt', view.pitch.toFixed(0), plain.pitch.toFixed(0)],
    ['zoom', view.zoom.toFixed(2), plain.zoom.toFixed(2)],
    ['show', layers.join('+'), OPENING.layers.join('+')],
  ];
  return `#${[...columns.map(written), ...notes.filter(([, value, usual]) => value !== usual).map(([name, value]) => `${name}=${value}`)].join('&')}`;
};

export const showFrom = (hash: string): Show => {
  const said = new URLSearchParams(hash.slice(1).replace(/%[0-9a-f]{2}/gi, (code) => String.fromCharCode(Number.parseInt(code.slice(1), 16))));
  const columns = [...said.keys()].flatMap(read);
  if (!columns.length) return OPENING;
  const number = (name: string, usual: number): number => {
    const value = Number(said.get(name) ?? usual);
    return Number.isFinite(value) ? value : usual;
  };
  const shot = said.get('shot') === 'wide' ? 'wide' : 'tight';
  const wanted = said.get('show')?.split(' ');
  const facing = turned({ yaw: 0, pitch: 0, zoom: 1 }, number('turn', VIEWS[shot].yaw), number('tilt', VIEWS[shot].pitch));
  return {
    columns: columns.slice(0, MOST_COLUMNS),
    moment: clamp(number('at', OPENING.moment), FIRST, LAST),
    playing: !said.has('at'),
    pace: PACES.find((pace) => pace === number('pace', OPENING.pace)) ?? OPENING.pace,
    shot,
    view: zoomed(facing, number('zoom', 1)),
    layers: wanted ? LAYERS.filter((layer) => wanted.includes(layer)) : OPENING.layers,
    choosing: null,
  };
};
