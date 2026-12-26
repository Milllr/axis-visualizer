import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Vec } from '../src/math.ts';
import { OPENING, VIEWS } from '../src/show/show.ts';
import { jumpOf } from '../src/trick/jump.ts';
import { type Take, newFrame } from '../src/trick/take.ts';
import { groundOf } from '../src/world/floor.ts';
import { project } from '../src/world/matrix.ts';
import { shoot } from '../src/world/shots.ts';
import { watch } from './watch.ts';

const SCREENS = { laptop: { width: 1440, height: 900, sheet: 219 }, pair: { width: 720, height: 900, sheet: 219 }, phone: { width: 390, height: 780, sheet: 226 } } as const;
const NAME = { top: 0.07, bottom: 0.49, edge: 0.86 } as const;
const STRIPES = 30;

const hillOf = (take: Take): Vec[] => {
  const ground = groundOf(take);
  const [from, to] = [jumpOf(take.table).from, take.touchdown[2] + 40];
  return Array.from({ length: 34 * Math.ceil(to - from) }, (_, i): Vec => {
    const [x, z] = [(i % 34) * 1.3 - 3, from + Math.floor(i / 34)];
    return [x, ground(x, z), z];
  });
};

const nameLeft = (take: Take, hill: readonly Vec[], moment: number, { width, height, sheet }: (typeof SCREENS)[keyof typeof SCREENS]): number => {
  const player = { id: 0, share: { at: 1, to: 1, speed: 0 }, frame: newFrame(), column: OPENING.columns[0]!, take };
  const plot = { area: { x: 0, y: 0, width, height }, settled: width, covered: sheet };
  const [picture] = shoot([player], [plot], { width, height, dense: 1 }, { ...OPENING, moment, layers: [] }, { ...VIEWS.tight, wide: 0, up: 0, peak: 100, clear: 0 });
  const snow = Array.from({ length: STRIPES }, () => 1);
  for (const point of hill) {
    const [across, up, deep] = project(picture!.sight.view, point);
    const stripe = Math.floor(((across / NAME.edge + 1) / 2) * STRIPES);
    if (deep > 1 && stripe >= 0 && stripe < STRIPES) snow[stripe] = Math.min(snow[stripe]!, ((1 - up) / 2) * (height / (height - sheet)));
  }
  return snow.reduce((sum, top) => sum + Math.min(1, Math.max(0, (top - NAME.top) / (NAME.bottom - NAME.top))), 0) / STRIPES;
};

test('snow never hides the name in the sky, from the run in to the ride away', () => {
  for (const words of ['left cork 720', 'right double misty 1260']) {
    const take = watch(words);
    const hill = hillOf(take);
    for (const [screen, size] of Object.entries(SCREENS))
      for (const moment of [-0.9, -0.42, -0.15, 0, 0.2, 0.5, 0.8, 1, 1.12, 1.6]) {
        const left = nameLeft(take, hill, moment, size);
        assert.ok(left > 0.8, `${words} on a ${screen} at ${moment}: only ${(left * 100).toFixed(0)}% of it left`);
      }
  }
});
