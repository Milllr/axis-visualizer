import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UP, distance, dot, rotate, spun, sub, unit } from '../src/math.ts';
import { SKI, type Side } from '../src/trick/body.ts';
import { GRABS, type Grab, degrees, landsSwitch } from '../src/trick/language.ts';
import { BOTH, eyesAhead, frameAt, frames, handAt, headAt, shoeAt, skiAt, watch } from './watch.ts';

const touching = (hand: Side, ski: Side, words: string): { gap: number; along: number } => {
  const take = watch(words);
  const frame = frameAt(take, take.flight * 0.47);
  const grip = handAt(frame, hand);
  let best = { gap: Infinity, along: 0 };
  for (let along = -SKI.length / 2; along <= SKI.length / 2; along += 0.01) {
    const gap = distance(grip, skiAt(frame, ski, along));
    if (gap < best.gap) best = { gap, along };
  }
  return best;
};

const HOLDS: Record<Exclude<Grab, 'none'>, { ski: 'same' | 'other'; where: 'tip' | 'boot' | 'tail' }> = {
  safety: { ski: 'same', where: 'boot' },
  mute: { ski: 'other', where: 'boot' },
  critical: { ski: 'other', where: 'boot' },
  japan: { ski: 'other', where: 'boot' },
  tail: { ski: 'same', where: 'tail' },
  blunt: { ski: 'same', where: 'tail' },
  stale: { ski: 'other', where: 'tail' },
  cuban: { ski: 'other', where: 'tail' },
  nose: { ski: 'same', where: 'tip' },
  truck: { ski: 'same', where: 'tip' },
};

for (const [grab, { ski, where }] of Object.entries(HOLDS) as [Exclude<Grab, 'none'>, (typeof HOLDS)[Exclude<Grab, 'none'>]][])
  test(`${GRABS[grab]} has a hand on the ${ski} ski by the ${where}`, () => {
    for (const [words, hand] of [
      [`cork 720 ${grab}`, 'R'],
      [`right misty 540 ${grab}`, 'L'],
      [`left 900 lead ${grab}`, 'L'],
      [`flatspin 540 ${grab}`, 'R'],
    ] as const) {
      const other = hand === 'L' ? 'R' : 'L';
      const { gap, along } = touching(hand, ski === 'same' ? hand : other, words);
      assert.ok(gap < 0.08, `${words}: hand is ${(gap * 100).toFixed(0)} cm from the ski`);
      if (where === 'tip') assert.ok(along > 0.35, `${words}: hand at ${along.toFixed(2)}`);
      if (where === 'tail') assert.ok(along < -0.35, `${words}: hand at ${along.toFixed(2)}`);
      if (where === 'boot') assert.ok(Math.abs(along) < 0.35, `${words}: hand at ${along.toFixed(2)}`);
    }
  });

test('a grab on the trampoline holds the shoe', () => {
  for (const [grab, { ski }] of Object.entries(HOLDS)) {
    const take = watch(`cork 720 ${grab}`, 'trampoline');
    const frame = frameAt(take, take.flight * 0.47);
    const foot = ski === 'same' ? 'R' : 'L';
    const gap = Math.min(...[-0.1, -0.05, 0, 0.05, 0.1, 0.15, 0.2].map((along) => distance(handAt(frame, 'R'), shoeAt(frame, foot, along))));
    assert.ok(gap < 0.1, `${grab}: hand is ${(gap * 100).toFixed(0)} cm from the shoe`);
  }
});

test('the head drops the way each trick is taught', () => {
  const drops = {
    'cork 720': 'back',
    'rodeo 540': 'back',
    'flatspin 540': 'back',
    'd spin 720': 'back',
    backflip: 'back',
    'bio 900': 'front',
    'misty 540': 'front',
    frontflip: 'front',
  };
  for (const [words, way] of Object.entries(drops)) {
    const take = watch(words);
    for (const frame of frames(take, take.flight * 0.12, take.flight)) {
      const [, up, ahead] = rotate(frame.aim, UP);
      if (up > 0.6) continue;
      assert.equal(ahead < 0 ? 'back' : 'front', way, words);
      break;
    }
  }
});

test('leans inside the range the sources give', () => {
  const degreesOver: Record<string, readonly [number, number]> = {
    'left 720': [0, 40],
    'cork 720': [78, 96],
    'bio 720': [70, 89],
    'misty 540': [91, 110],
    'rodeo 540': [108, 132],
    'd spin 720': [104, 130],
    backflip: [170, 180],
  };
  for (const [words, [least, most]] of Object.entries(degreesOver)) {
    const take = watch(words);
    let deepest = 0;
    for (const { aim } of frames(take, 0, take.flight)) deepest = Math.max(deepest, (Math.acos(rotate(aim, UP)[1]) * 180) / Math.PI);
    assert.ok(deepest >= least && deepest <= most, `${words} leans ${deepest.toFixed(0)}`);
  }
});

test('takes off and lands facing the way the name says', () => {
  for (const words of ['cork 720', 'cork 900', 'switch bio 540', 'switch right misty 720', 'rodeo 540', 'backflip', 'switch frontflip', 'right 180', 'lincoln']) {
    const take = watch(words);
    const facing = (time: number): boolean => skiAt(frameAt(take, time), 'L', 0.5)[2] > skiAt(frameAt(take, time), 'L', -0.5)[2];
    assert.equal(facing(-0.6), !take.trick.switch, `${words} takeoff`);
    assert.equal(facing(take.flight + 0.4), !landsSwitch(take.trick), `${words} landing`);
  }
});

test('a right trick is the mirror of a left one', () => {
  const left = watch('left cork 900 mute');
  const right = watch('right cork 900 mute');
  for (let time = left.start; time < left.end; time += 0.05) {
    const [lx, ly, lz] = headAt(frameAt(left, time));
    const [rx, ry, rz] = headAt(frameAt(right, time));
    assert.ok(Math.hypot(lx + rx, ly - ry, lz - rz) < 1e-3, `heads part at ${time.toFixed(2)}`);
    for (const hand of BOTH) {
      const [ax, ay, az] = handAt(frameAt(left, time), hand);
      const [bx, by, bz] = handAt(frameAt(right, time), hand === 'L' ? 'R' : 'L');
      assert.ok(Math.hypot(ax + bx, ay - by, az - bz) < 1e-3, `hands part at ${time.toFixed(2)}`);
    }
  }
});

const IN_SIGHT = 70;

test('the eyes find the landing before the skis do', () => {
  for (const words of ['cork 720', 'left 720', 'misty 540', 'switch 540', 'double cork 1080', 'backflip']) {
    const take = watch(words);
    const frame = frameAt(take, take.flight * 0.93);
    const away = unit(sub(take.touchdown, headAt(frame)));
    const off = (Math.acos(dot(eyesAhead(frame), away)) * 180) / Math.PI;
    assert.ok(off < IN_SIGHT, `${words}: looking ${off.toFixed(0)} degrees away from the landing`);
  }
});

test('turns the way and as often as the name says, and goes over once per cork', () => {
  for (const words of ['left 720', 'right 1080', 'cork 360', 'right cork 900', 'double cork 1080', 'triple cork 1440', 'switch bio 720', 'right double misty 1080', 'rodeo 540']) {
    const take = watch(words);
    const { trick } = take;
    let last = frameAt(take, 0).aim;
    let [twist, flips, under] = [0, 0, false];
    for (const { aim } of frames(take, 0, take.flight)) {
      twist += dot(spun(last, aim), rotate(last, UP)) / (2 * Math.PI);
      last = aim;
      const [, up] = rotate(aim, UP);
      if (up < 0.5 && !under) flips++;
      under = up < 0.5 || (under && up < 0.75);
    }
    const turns = degrees(trick) / 360;
    const round = trick.side === 'left' ? twist : -twist;
    assert.equal(flips, trick.family === 'spin' ? 0 : trick.corks.length, words);
    assert.ok(round > turns - flips / 2 - 0.01 && round < turns + 0.01, `${words} twists ${round.toFixed(2)} times`);
  }
});
