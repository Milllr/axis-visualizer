import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Covers, type Player, isGone, placed, recast, resize } from '../src/show/layout.ts';
import { showFrom } from '../src/show/link.ts';
import { MOST_COLUMNS, OPENING, type Show, choose, join, leave } from '../src/show/show.ts';

const WINDOW = { width: 1200, height: 800, dense: 1 };
const PHONE = { width: 400, height: 800, dense: 1 };

const settled = (players: Player[], show: Show): Player[] => {
  while (resize(players, 1 / 60));
  return players.filter((player) => !isGone(player, show));
};
const ids = (players: readonly Player[]): number[] => players.map(({ id }) => id);

test('tricks side by side share the window and stay in order while one comes and one goes', () => {
  let show = OPENING;
  let players = settled(recast([], show.columns, show, false), show);
  show = join(show);
  players = recast(players, show.columns, show, false);
  resize(players, 1 / 60);
  const covers: Covers = { sheet: 200, strips: new Map() };
  const plots = placed(players, WINDOW, covers, false);
  assert.ok(plots[2]!.area.width > 0 && plots[2]!.area.width < plots[0]!.area.width);
  assert.ok(Math.abs(plots.reduce((sum, { area }) => sum + area.width, 0) - 1200) < 1e-6);
  assert.ok(plots.every(({ covered, settled }) => covered === 200 && settled === 400));
  players = settled(players, show);
  show = leave(0)(show);
  players = settled(recast(players, show.columns, show, false), show);
  assert.deepEqual(ids(players), [1, 2]);
  assert.deepEqual(placed(players, WINDOW, covers, false).map(({ area }) => area.width), [600, 600]);
});

test('a second link opens in its own order, whoever is on screen already', () => {
  const before = leave(0)(OPENING);
  let players = settled(recast([], before.columns, before, false), before);
  assert.deepEqual(ids(players), [1]);
  const next = showFrom('#right-misty-540&left-rodeo-540');
  players = recast(players, next.columns, next, false);
  assert.deepEqual(players.map(({ column }) => column.trick.family), ['misty', 'rodeo']);
  const last = showFrom('#left-360');
  assert.deepEqual(ids(recast(settled(players, next), last.columns, last, false)), [0, 1]);
});

test('there are never more riders than the renderer has room for', () => {
  let show = join(join(OPENING));
  let players = settled(recast([], show.columns, show, false), show);
  for (let i = 0; i < 6; i++) {
    show = i % 2 ? join(show) : leave(show.columns[0]!.id)(show);
    players = recast(players, show.columns, show, false);
    resize(players, 1 / 60);
    assert.ok(players.length <= MOST_COLUMNS, ids(players).join());
    assert.ok(show.columns.every(({ id }) => ids(players).includes(id)));
  }
});

test('a phone stacks them, keeps each one clear of its own words and gives the chosen one everything', () => {
  let show = OPENING;
  let players = settled(recast([], show.columns, show, true), show);
  const covers: Covers = { sheet: 120, strips: new Map([[0, 60], [1, 90]]) };
  assert.deepEqual(placed(players, PHONE, covers, true), [
    { area: { x: 0, y: 0, width: 400, height: 340 }, settled: 400, covered: 60 },
    { area: { x: 0, y: 340, width: 400, height: 460 }, settled: 400, covered: 210 },
  ]);
  show = choose(0, 'grab')(show);
  players = settled(recast(players, show.columns, show, true), show);
  assert.deepEqual(ids(players), [0, 1]);
  assert.deepEqual(placed(players, PHONE, covers, true).map(({ area }) => area.height), [680, 120]);
});
