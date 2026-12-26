import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Vec, mix } from '../src/math.ts';
import { placed } from '../src/show/layout.ts';
import { showFrom } from '../src/show/link.ts';
import { jumpOf } from '../src/trick/jump.ts';
import { type Take, bake, newFrame } from '../src/trick/take.ts';
import { groundOf } from '../src/world/floor.ts';
import { SLOPE_SHEET, slopeVertices, tilesOf } from '../src/world/hill.ts';
import { type Box, project, touches } from '../src/world/matrix.ts';
import type { Picture } from '../src/world/scene.ts';
import { joined, jointOf } from '../src/world/seam.ts';
import { shoot } from '../src/world/shots.ts';

const PANE = { width: 1440, height: 900, dense: 1 };
const { height: HEIGHT } = PANE;
const SHEET = 219;
const FLOOR = (2 * SHEET) / HEIGHT - 1;
const FLOATS = 6;
const [SAMPLES, STEEPEST] = [16, 1.15];
const SKIS = [[-0.35, -0.9], [-0.35, 0.9], [0.35, -0.9], [0.35, 0.9]] as const;

const takes = new Map<string, Take>();
const takeFor = (column: { readonly trick: Parameters<typeof bake>[0]; readonly place: Take['place'] }): Take => {
  const key = JSON.stringify([column.trick, column.place]);
  const take = takes.get(key) ?? bake(column.trick, column.place);
  takes.set(key, take);
  return take;
};
const filmed = (hash: string, pane = PANE): { pictures: Picture[]; takes: Take[] } => {
  const show = showFrom(hash);
  const players = show.columns.map((column) => ({ id: column.id, share: { at: 1, to: 1, speed: 0 }, frame: newFrame(), column, take: takeFor(column) }));
  const plots = placed(players, pane, { sheet: SHEET, strips: new Map() }, false);
  const from = { ...show.view, wide: show.shot === 'wide' ? 1 : 0, up: 0, peak: 0, clear: 0 };
  return { pictures: shoot(players, plots, pane, show, from), takes: players.map(({ take }) => take) };
};
const risen = ({ sight, shifts, area, melts, rider }: Picture, point: Vec): Vec => {
  const [x, y, deep] = project(sight.view, point);
  return [x, y + joined(shifts, jointOf(area.width, melts[1], rider), x)(deep), deep];
};

interface Hill {
  readonly points: Float32Array;
  readonly tiles: readonly Box[];
}
const hills = new Map<number, Hill>();
const hillFor = (table: number): Hill => {
  const known = hills.get(table);
  if (known) return known;
  const points = slopeVertices(jumpOf(table));
  const hill = { points, tiles: tilesOf(points) };
  hills.set(table, hill);
  return hill;
};
const skylineOf = (picture: Picture, at: number): number => {
  const { points, tiles } = hillFor(picture.table);
  const each = SLOPE_SHEET.length / tiles.length;
  const seen = new Map<number, Vec>();
  const corner = (i: number): Vec => {
    const index = SLOPE_SHEET[i]! * FLOATS;
    const point = seen.get(index) ?? risen(picture, [points[index]!, points[index + 1]!, points[index + 2]!]);
    seen.set(index, point);
    return point;
  };
  let top = FLOOR;
  tiles.forEach((tile, t) => {
    if (!touches(picture.sight.view, tile, [at - 0.01, at + 0.01])) return;
    for (let i = t * each; i < (t + 1) * each; i++) {
      const [one, other] = [corner(i), corner(i % 3 === 2 ? i - 2 : i + 1)];
      if (one[0] > at === other[0] > at || Math.min(one[2], other[2]) < 0.1) continue;
      top = Math.max(top, one[1] + ((at - one[0]) * (other[1] - one[1])) / (other[0] - one[0]));
    }
  });
  return top;
};

test('two hills meet at one height, from wherever you look', () => {
  const views = ['at=-0.5', 'at=1.1', 'at=0.3&turn=50', 'at=0.8&turn=60', 'at=0.9&turn=75', 'at=0.9&turn=90', 'at=0.5&turn=135', 'at=1.2&turn=180'];
  const behind = ['at=1.1&turn=-120', 'at=0.2&turn=-105', 'at=0.95&turn=-90', 'at=0.95&turn=-60', 'at=-0.5&turn=-45', 'at=1.1&turn=0'];
  for (const view of [...views, ...behind]) {
    const { pictures: [one, other] } = filmed(`#left-cork-720&left-triple-cork-1800&${view}`);
    const border = 1 - (2 * one!.melts[1]) / one!.area.width;
    const step = ((skylineOf(other!, -1) - skylineOf(one!, border)) * HEIGHT) / 2;
    assert.ok(Math.abs(step) < 4, `a step of ${step.toFixed(1)} px with ${view}`);
  }
});

test('the snow between two riders rolls, it never stands up like a wall', () => {
  for (const at of [0.9, 0.92, 0.95, 1.2])
    filmed(`#left-cork-720&left-bio-720&at=${at}`).pictures.forEach((picture, i) => {
      const border = 1 - (2 * picture.melts[1]) / picture.area.width;
      const heights = Array.from({ length: SAMPLES + 1 }, (_, k) => skylineOf(picture, mix(-1, border, k / SAMPLES)));
      const apart = ((border + 1) / SAMPLES) * picture.area.width;
      const steepest = Math.max(...heights.slice(1).map((height, k) => Math.abs(height - heights[k]!) * HEIGHT)) / apart;
      assert.ok(steepest < STEEPEST, `the snow in column ${i} stands ${((Math.atan(steepest) * 180) / Math.PI).toFixed(0)} degrees steep at ${at}`);
    });
});

test('the snow under the skis stays where it is, however the hills bend to meet', () => {
  for (const view of ['', '&shot=wide', '&turn=60', '&turn=-45', '&turn=120'])
    for (const at of [-0.9, -0.5, -0.2, 1.05, 1.2, 1.6]) {
      const { pictures, takes: ridden } = filmed(`#left-cork-720&left-triple-cork-1800&right-misty-540&at=${at}${view}`);
      pictures.forEach((picture, i) => {
        const ground = groundOf(ridden[i]!);
        const [x, , z] = picture.frames[0].centre;
        for (const [aside, along] of SKIS) {
          const under: Vec = [x + aside, ground(x + aside, z + along), z + along];
          const moved = (Math.abs(risen(picture, under)[1] - project(picture.sight.view, under)[1]) * HEIGHT) / 2;
          assert.ok(moved < 1, `the snow moves ${moved.toFixed(1)} px in column ${i} at ${at}${view}`);
        }
      });
    }
});

test('the snow holds together in windows of any shape, seen from anywhere', () => {
  const shapes = [PANE, { width: 844, height: 390, dense: 3 }, { width: 2434, height: 323, dense: 1.25 }, { width: 720, height: 1500, dense: 1 }];
  const pairs = ['left-cork-720&left-triple-cork-2160', 'left-cork-720-on-trampoline&left-bio-720-on-trampoline'];
  for (const pane of shapes)
    for (const pair of pairs)
      for (const zoom of [0.45, 1, 3])
        for (const tilt of [-14, 11, 45, 80])
          for (const turn of [-170, -90, -8, 60, 120])
            for (const { shifts } of filmed(`#${pair}&at=0.9&shot=wide&zoom=${zoom}&tilt=${tilt}&turn=${turn}`, pane).pictures)
              for (const { move, over } of shifts) {
                const where = `${pair} ${pane.width}x${pane.height} zoom ${zoom} tilt ${tilt} turn ${turn}`;
                assert.ok(Math.abs(move) <= 1.5, `the snow moves by ${move} in ${where}`);
                assert.ok(Number.isFinite(over), `the snow is pulled over ${over} m in ${where}`);
              }
});
