import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FIRST, LANDING, LAST, LIP, STOPS, advance, momentOf, nextStop, phaseAt, secondsOf } from '../src/show/clock.ts';
import { linkTo, showFrom } from '../src/show/link.ts';
import { OPENING, attempt, choicesOf, choose, join, leave, move, onStage, orbit, pick, recount, reshoot, retrick, scrub, toggle } from '../src/show/show.ts';
import { type Trick, change, hear, say } from '../src/trick/language.ts';

const trick = (words: string): Trick => hear(words).trick!;
const same = (a: number, b: number): void => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test('two tricks of different length leave the lip and land together', () => {
  const [short, long] = [{ flight: 1.1 }, { flight: 2.9 }];
  for (const take of [short, long]) {
    same(secondsOf(take, LIP), 0);
    same(secondsOf(take, LANDING), take.flight);
    for (const moment of [FIRST, -0.4, 0.3, 0.99, 1.4, LAST]) same(momentOf(take, secondsOf(take, moment)), moment);
  }
});

test('the longest trick plays at true speed and starts over after the ride out', () => {
  const long = { flight: 2 };
  same(advance(0, 0.5, long), 0.25);
  same(advance(-0.5, 0.25, long), -0.25);
  assert.equal(advance(LAST, 0.1, long), FIRST);
});

test('stepping through the stops visits every phase in order', () => {
  const phases = Object.keys(STOPS);
  let at = FIRST;
  const seen = phases.map(() => phaseAt((at = nextStop(at, 1))));
  assert.deepEqual(seen, phases);
  assert.equal(nextStop(at, 1), FIRST);
});

test('a link opens the same setup at the same moment', () => {
  const setups = [
    scrub(0.42)(OPENING),
    scrub(-0.3)(orbit(100, 30)(move(1)(OPENING))),
    retrick(0, { family: 'misty', total: 1080, count: 2, corks: [360, 720], grab: 'truck', lead: true, switch: true, side: 'right' })(OPENING),
    toggle('sequence')(reshoot(join(join(OPENING)))),
    { ...OPENING, layers: [], pace: 0.1 as const },
  ];
  for (const setup of setups) {
    const again = showFrom(linkTo(setup));
    assert.equal(linkTo(again), linkTo(setup));
    assert.deepEqual(again.columns.map(({ trick: each, place }) => [say(each), place]), setup.columns.map(({ trick: each, place }) => [say(each), place]));
    assert.deepEqual([again.shot, again.pace, again.layers, again.playing], [setup.shot, setup.pace, setup.layers, setup.playing]);
  }
});

test('a broken link still opens on something', () => {
  for (const hash of ['', '#', '#nonsense', '#at=banana', '#%', '#left-cork-720&at=banana&turn=&zoom=-4&shot=upside&show=ufo']) {
    const { columns, moment, view } = showFrom(hash);
    assert.ok(columns.length > 0 && Number.isFinite(moment) && Number.isFinite(view.yaw) && view.zoom > 0, hash);
  }
});

test('trying a trick shows it and leaving puts the old one back', () => {
  const looking = attempt(trick('misty 540'))(choose(1, 'family')(OPENING));
  assert.deepEqual(onStage(looking).map(({ trick: each }) => each.family), ['cork', 'misty']);
  assert.deepEqual(looking.columns, OPENING.columns);
  assert.equal(pick(1, trick('misty 540'))(looking).columns[1]!.trick.family, 'misty');
});

test('asking for the same choices twice puts them away', () => {
  const asked = choose(1, 'grab')(OPENING);
  assert.equal(choose(1, 'grab')(asked).choosing, null);
  assert.equal(choose(0, 'grab')(asked).choosing?.id, 0);
  assert.equal(choose(1, 'degrees')(asked).choosing?.topic, 'degrees');
});

test('counting up to a triple leads back to where it started', () => {
  const rounds: Record<string, readonly string[]> = {
    'cork 720': ['left double cork 1080', 'left triple cork 1440', 'left cork 720'],
    'misty 540': ['left double misty 1080', 'left triple misty 1440', 'left misty 540'],
    'rodeo 540': ['left double rodeo 1080', 'left triple rodeo 1080', 'left rodeo 540'],
    'flatspin 360': ['left double flatspin 900', 'left flatspin 360', 'left double flatspin 900'],
    backflip: ['double backflip', 'triple backflip', 'backflip'],
  };
  for (const [words, round] of Object.entries(rounds)) {
    let now = trick(words);
    assert.deepEqual(round.map(() => say((now = change(now, recount(now))))), round);
  }
});

test('every choice on offer is a trick that can be said and heard', () => {
  for (const words of ['cork 720', 'double cork 1260', 'triple bio 1620', 'spin 360', 'double backflip', 'lincoln loop'])
    for (const topic of ['family', 'degrees', 'split', 'grab'] as const)
      for (const choice of choicesOf(trick(`${words} mute`), topic)) assert.deepEqual(hear(say(choice.trick)).trick, choice.trick);
});

test('there are one to four columns and each keeps its own name when another leaves', () => {
  let show = OPENING;
  for (let i = 0; i < 5; i++) show = join(show);
  assert.equal(show.columns.length, 4);
  assert.equal(new Set(show.columns.map(({ trick: { family } }) => family)).size, 4);
  const [, second] = show.columns;
  for (const { id } of show.columns) if (id !== second!.id) show = leave(id)(show);
  assert.deepEqual(show.columns, [second]);
  assert.equal(leave(second!.id)(show), show);
});
