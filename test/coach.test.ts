import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FORWARD, UP, dot, rotate } from '../src/math.ts';
import { type Lesson, lessonOf } from '../src/trick/coach.ts';
import { FAMILIES, KINDS, hear } from '../src/trick/language.ts';
import { frameAt, frames, watch } from './watch.ts';

const SAYS_BACK = /back|behind|over your head/;
const SAYS_FRONT = /chest|forward/;
const TIPPED = 0.6;

const headFirst = (words: string): 'back' | 'front' => {
  const take = watch(words);
  const [aside, , along] = rotate(frameAt(take, 0).aim, FORWARD);
  for (const frame of frames(take, take.flight * 0.12, take.flight)) {
    const spine = rotate(frame.aim, UP);
    if (spine[1] < TIPPED) return dot(spine, [aside, 0, along]) < 0 ? 'back' : 'front';
  }
  throw new Error(`${words} never tips`);
};
const taught = (words: string): Lesson => lessonOf(hear(words).trick!);

test('the words for the throw send the body the way it really goes', () => {
  for (const family of FAMILIES)
    for (const start of ['', 'switch ']) {
      if (family === 'spin' || family === 'lincoln') continue;
      const words = `${start}${KINDS[family].name}`;
      const line = taught(words).throw;
      const [right, wrong] = headFirst(words) === 'back' ? [SAYS_BACK, SAYS_FRONT] : [SAYS_FRONT, SAYS_BACK];
      assert.match(line, right, words);
      assert.doesNotMatch(line, wrong, words);
    }
});

test('a line only names a side where the trick has one', () => {
  for (const family of FAMILIES) {
    const [left, right] = [taught(`left ${KINDS[family].name}`), taught(`right ${KINDS[family].name}`)];
    for (const [phase, line] of Object.entries(left) as [keyof Lesson, string][]) {
      const mirrored = line.replace(/\b(left|right)\b/g, (side) => (side === 'left' ? 'right' : 'left'));
      assert.equal(right[phase], mirrored, `${family} at ${phase}`);
    }
  }
});
