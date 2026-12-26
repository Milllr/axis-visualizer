import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  COUNTS,
  FAMILIES,
  GRABS,
  type Grab,
  KINDS,
  type Trick,
  change,
  degrees,
  hear,
  landsSwitch,
  mostCorks,
  say,
  splits,
  usual,
} from '../src/trick/language.ts';

const grabs = Object.keys(GRABS) as Grab[];
const flags = [false, true];

function* everyTrick(): Generator<Trick> {
  for (const family of FAMILIES)
    for (const total of KINDS[family].totals)
      for (const count of KINDS[family].counted === 'flips' ? [total / 360] : COUNTS.map((_, i) => i + 1).slice(0, mostCorks(family, total)))
        for (const corks of KINDS[family].counted === 'flips' ? [undefined] : splits(total, count))
          for (const side of ['left', 'right'] as const)
            for (const backwards of flags)
              for (const grab of grabs)
                for (const lead of grab === 'none' ? [false] : flags) {
                  if (!KINDS[family].sided && side === 'right') continue;
                  yield change(usual(family), { total, count, side, switch: backwards, grab, lead, ...(corks ? { corks } : {}) });
                }
}

test('every trick has a name, and its name leads back to it', () => {
  let count = 0;
  for (const trick of everyTrick()) {
    assert.deepEqual(hear(say(trick)), { trick, lost: [] }, say(trick));
    count++;
  }
  assert.ok(count > 10_000);
});

test('hears tricks the way skiers type them', () => {
  const heard: Record<string, string> = {
    'cork 7': 'left cork 720',
    'sw left 9 japan': 'switch left 900 japan',
    'dub cork 10 mute': 'left double cork 1080 mute',
    'Right Misty 5': 'right misty 540',
    'switch left double cork 1080 mute': 'switch left double cork 1080 mute',
    'back flip': 'backflip',
    'triple cork 14 lead tail': 'left triple cork 1440 lead tail',
    'rodeo 540 truck': 'left rodeo 540 truck driver',
    '360': 'left 360',
    'double cork 1260 9 3': 'left double cork 1260 9 3',
    lincoln: 'left lincoln loop',
    'cork7+cork3': 'left double cork 1080 7 3',
    'cork 3 to cork 7': 'left double cork 1080 3 7',
    'dub cork 7 3': 'left double cork 1080 7 3',
    'dub 1080 cork': 'left double cork 1080',
    'forward left single cork 720 no grab': 'left cork 720',
    'flat spin 360': 'left flatspin 360',
    'flat 5': 'left flatspin 540',
    'dub 10': 'left double cork 1080',
    'left dub 16 blunt': 'left double cork 1620 blunt',
    'right dub 16 japan': 'right double cork 1620 japan',
    '7+3': 'left double cork 1080 7 3',
    'switch left triple cork 2160 mute': 'switch left triple cork 2160 mute',
    'trip 19 safety': 'left triple cork 1980 safety',
    'switch right 12 cuban': 'switch right 1260 cuban',
    'switch right triple misty 16 safety': 'switch right triple misty 1620 safety',
    'left double cork 2160 lead stalefish': 'left double cork 2160 lead stale',
    'rodeo 540 opp mute': 'left rodeo 540 lead mute',
    'dub cork 10 truckdriver': 'left double cork 1080 truck driver',
  };
  for (const [typed, said] of Object.entries(heard)) {
    const { trick, lost } = hear(typed);
    assert.ok(trick, typed);
    assert.equal(say(trick), said);
    assert.deepEqual(lost, [], typed);
  }
  for (const nonsense of ['', 'hello', 'pizza 17', '???']) assert.equal(hear(nonsense).trick, null, nonsense);
});

test('names the words it did not know', () => {
  const missed: Record<string, readonly string[]> = {
    'cork 17': ['17'],
    'cork 7 esco': ['esco'],
    'underflip 540': ['underflip'],
    'misty 1800': ['1800'],
    'double cork 360': ['double'],
    'cork misty 5': ['misty'],
  };
  for (const [typed, lost] of Object.entries(missed)) assert.deepEqual(hear(typed).lost, lost, typed);
});

test('any change to a trick gives a trick that exists', () => {
  let trick = usual('cork');
  for (let i = 0; i < 4000; i++) {
    const pick = (n: number): number => (i * 7919 + n * 104729) % 9973;
    trick = change(trick, [
      { family: FAMILIES[pick(1) % FAMILIES.length]! },
      { total: (pick(2) % 14) * 180 },
      { count: (pick(3) % 5) + 1 },
      { grab: grabs[pick(4) % grabs.length]! },
      { corks: [360, 360 + (pick(5) % 4) * 180] },
    ][pick(0) % 5]!);
    const { totals } = KINDS[trick.family];
    assert.ok((totals as readonly number[]).includes(degrees(trick)), say(trick));
    assert.ok(trick.corks.length <= Math.max(mostCorks(trick.family, degrees(trick)), 1), say(trick));
    assert.ok(trick.corks.every((cork) => cork % 180 === 0 && cork > 0), say(trick));
  }
});

test('knows which tricks come down backwards', () => {
  const backwards = { 'cork 720': false, 'cork 900': true, 'switch cork 900': false, 'misty 540': true, backflip: false, 'switch backflip': true, 180: true };
  for (const [words, expected] of Object.entries(backwards)) assert.equal(landsSwitch(hear(words).trick!), expected, words);
});
