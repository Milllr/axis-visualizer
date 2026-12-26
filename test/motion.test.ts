import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Quat, RADIANS, type Vec, length, spun, sub } from '../src/math.ts';
import { BONES } from '../src/trick/body.ts';
import { jumpOf } from '../src/trick/jump.ts';
import { BOTH, aims, frames, jointsAroundCentre, skiAt, watch } from './watch.ts';

const RATE = 120;
const SNAP_METRES = 0.09;
const SNAP_DEGREES = 40;
const LIP = 0.02;

const TRICKS = [
  '180',
  'left 1440',
  'switch right 900 japan',
  'cork 360',
  'cork 720 mute',
  'double cork 1080 safety',
  'triple cork 1800',
  'switch triple cork 2160 mute',
  'double bio 1980 lead stale',
  'switch right double cork 1260',
  'bio 900 critical',
  'misty 540 tail',
  'double misty 1080',
  'rodeo 540 stale',
  'flatspin 540 cuban',
  'd spin 720 nose',
  'triple backflip',
  'frontflip blunt',
  'switch backflip',
  'lincoln loop truck driver',
];

for (const place of ['snow', 'trampoline'] as const)
  test(`no part of the body ever snaps, on ${place}`, () => {
    for (const words of TRICKS) {
      const take = watch(words, place);
      let last: Vec[] | null = null;
      let moved: Vec[] | null = null;
      for (const frame of frames(take, take.start, take.end, RATE)) {
        const now = jointsAroundCentre(frame);
        const step = last && now.map((joint, bone) => sub(joint, last![bone]!));
        if (step && moved)
          step.forEach((move, bone) => {
            const snap = length(sub(move, moved![bone]!));
            assert.ok(snap < SNAP_METRES, `${words}: ${BONES[bone]} snaps ${(snap * 100).toFixed(0)} cm at ${frame.time.toFixed(2)} s`);
          });
        last = now;
        moved = step;
      }
    }
  });

test('no limb ever spins around itself', () => {
  for (const place of ['snow', 'trampoline'] as const)
    for (const words of TRICKS) {
      const take = watch(words, place);
      let last: Quat[] | null = null;
      for (const frame of frames(take, take.start, take.end, RATE)) {
        const now = aims(frame);
        now.forEach((aim, bone) => {
          const snap = last ? length(spun(last[bone]!, aim)) / RADIANS : 0;
          assert.ok(snap < SNAP_DEGREES, `${words} on ${place}: ${BONES[bone]} spins ${snap.toFixed(0)} degrees at ${frame.time.toFixed(2)} s`);
        });
        last = now;
      }
    }
});

test('skis stay on the snow until the lip and after the landing', () => {
  for (const words of TRICKS) {
    const take = watch(words);
    const { ground } = jumpOf(take.table);
    for (const frame of frames(take, take.start, take.end, 60)) {
      const flying = frame.time > 0 && frame.time < take.flight;
      for (const side of BOTH)
        for (const along of [-0.55, 0, 0.55]) {
          const at = skiAt(frame, side, along);
          const gap = at[1] - ground(at[2]).height;
          if (flying) assert.ok(gap > -0.05, `${words}: ski ${gap.toFixed(3)} m under the snow at ${frame.time.toFixed(2)} s`);
          else if (frame.time >= 0 || at[2] < -LIP)
            assert.ok(Math.abs(gap) < 0.03, `${words}: ski ${gap.toFixed(3)} m off the snow at ${frame.time.toFixed(2)} s`);
        }
    }
  }
});
