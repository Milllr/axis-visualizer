import type { Take } from '../trick/take.ts';
import { type Change, LAYERS, MOST_COLUMNS, MOST_ROWS, type Pace, type Show, join, play, reshoot, slower, toggle } from '../show/show.ts';
import { label, make, write } from './make.ts';
import { timeline } from './timeline.ts';

const SPEEDS: Readonly<Record<Pace, string>> = { 1: 'full speed', 0.5: 'half speed', 0.25: 'quarter speed', 0.1: 'tenth speed' };
const SAID_FOR = 1600;

export interface Bar {
  readonly node: HTMLElement;
  readonly show: (show: Show, stacked: boolean) => void;
  readonly live: (moment: number, take: Take | undefined) => void;
}

export const bar = (act: (change: Change) => void, link: () => string): Bar => {
  const word = (words: string, change: Change, className = ''): HTMLButtonElement =>
    make('button', { type: 'button', textContent: words, className, onclick: () => act(change) });
  const start = word('', play, 'play');
  const pace = word('', slower, 'swap');
  const shot = word('', reshoot, 'swap');
  const layers = LAYERS.map((layer) => word(layer, toggle(layer), `layer ${layer}`));
  const add = word('add', join);
  const share = make('button', { type: 'button', textContent: 'share' });
  const time = timeline(act);

  let later = 0;
  const answer = (words: string): void => {
    write(share, words);
    clearTimeout(later);
    later = window.setTimeout(() => write(share, 'share'), SAID_FOR);
  };
  share.addEventListener('click', () => {
    const url = link();
    const lost = ({ name }: Error): void => {
      if (name !== 'AbortError') answer('copy the address');
    };
    if (matchMedia('(pointer: coarse)').matches && 'share' in navigator) navigator.share({ url }).catch(lost);
    else navigator.clipboard.writeText(url).then(() => answer('copied'), lost);
  });

  return {
    node: make('div', { className: 'bar' }, start, time.node, make('div', { className: 'tools' }, pace, shot, ...layers, add, share)),
    show: ({ playing, pace: speed, shot: seen, layers: on, columns }, stacked) => {
      label(start, { label: playing ? 'pause' : 'play' });
      start.toggleAttribute('data-playing', playing);
      write(pace, SPEEDS[speed]);
      write(shot, `${seen} shot`);
      LAYERS.forEach((layer, i) => label(layers[i]!, { pressed: String(on.includes(layer)) }));
      add.disabled = columns.length >= (stacked ? MOST_ROWS : MOST_COLUMNS);
    },
    live: time.live,
  };
};
