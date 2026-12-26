import { type Frame, type Take, newFrame } from '../trick/take.ts';
import { type Column, MOST_COLUMNS, type Show } from './show.ts';
import { type Spring, follow, rest } from './spring.ts';

export interface Pane {
  readonly width: number;
  readonly height: number;
  readonly dense: number;
}

export interface Area {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface Plot {
  readonly area: Area;
  readonly settled: number;
  readonly covered: number;
}

export interface Covers {
  readonly sheet: number;
  readonly strips: ReadonlyMap<number, number>;
}

export interface Player {
  readonly id: number;
  readonly share: Spring;
  readonly frame: Frame;
  column: Column;
  take: Take | undefined;
}

export const LOOKS_UP = 0.56;
const QUICKNESS = 13;
const CLOSE = 5e-4;

export const isStacked = ({ width, height }: Pane): boolean => width < 700 && width < height;

export const recast = (players: readonly Player[], columns: readonly Column[], { choosing }: Pick<Show, 'choosing'>, stacked: boolean): Player[] => {
  const cast = columns.map((column): Player => {
    const known = players.find(({ id }) => id === column.id);
    const player = known ?? { id: column.id, share: rest(players.length ? 0 : 1), frame: newFrame(), column, take: undefined };
    player.column = column;
    player.share.to = stacked && choosing && choosing.id !== column.id ? 0 : 1;
    return player;
  });
  const leaving = players.filter((player) => !cast.includes(player));
  for (const { share } of leaving) share.to = 0;
  const all = leaving.reduce((row, player) => row.toSpliced(row.indexOf(players[players.indexOf(player) - 1]!) + 1, 0, player), cast);
  return all.length > MOST_COLUMNS ? cast : all;
};

export const resize = (players: readonly Player[], seconds: number): boolean =>
  players.reduce((moving, { share }) => follow(share, seconds, QUICKNESS, CLOSE) || moving, false);

export const isGone = ({ id, share }: Player, { columns }: Pick<Show, 'columns'>): boolean =>
  share.at === 0 && share.to === 0 && columns.every((column) => column.id !== id);

export const placed = (players: readonly Player[], { width, height }: Pane, { sheet, strips }: Covers, stacked: boolean): Plot[] => {
  const whole = players.reduce((sum, { share }) => sum + share.at, 0);
  const settled = stacked ? width : width / players.filter(({ share }) => share.to).length;
  const room = stacked ? height - sheet : width;
  let from = 0;
  return players.map(({ id, share }, i) => {
    const size = (share.at / whole) * room;
    const start = from;
    from += size;
    if (!stacked) return { area: { x: start, y: 0, width: size, height }, settled, covered: sheet };
    const under = i === players.length - 1 ? sheet : 0;
    return { area: { x: 0, y: start, width, height: size + under }, settled, covered: (strips.get(id) ?? 0) + under };
  });
};
