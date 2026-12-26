import { LEFT, type Quat, STILL, UP, type Vec, add, clamp, compose, dot, mix, rotate, scale, sub, turn } from '../math.ts';
import { GRAVITY, type Jump, fly, speedAt, speedOver } from './jump.ts';
import { type Trick, degrees, landsSwitch } from './language.ts';

export const RATE = 60;
export const TICK = 1 / RATE;
export const EARLIEST = -90;
export const RUNOUT = 82;
const LONGEST = 4.5;
const KEPT = 0.97;
const CONTACT = 0.36;
const BEAT = Math.PI / CONTACT;
const SETTLES = 3.4;
const SOFT = 1.3;

interface Stand {
  readonly aim: Quat;
  readonly centre: Vec;
}

export interface Stands {
  readonly early: Vec;
  readonly leaving: Vec;
  readonly landing: Vec;
}

export interface Course {
  readonly flight: number;
  readonly touch: number;
  readonly touchdown: Vec;
  readonly slope: number;
  readonly impact: number;
  readonly before: (tick: number, stands: Vec) => Stand;
  readonly through: (tick: number) => Vec;
  readonly after: (tick: number, stands: Vec) => Stand;
}

const TURNED = turn(UP, Math.PI);
const onSlope = (slope: number, reversed: boolean): Quat => compose(turn(LEFT, -slope), reversed ? TURNED : STILL);

const search = (low: number, high: number, beyond: (value: number) => boolean): number => {
  let from = low;
  let to = high;
  for (let i = 0; i < 36; i++) {
    const middle = (from + to) / 2;
    if (beyond(middle)) from = middle;
    else to = middle;
  }
  return (from + to) / 2;
};

const flightOver = (ground: Jump['ground'], from: Vec, speed: Vec, landing: Vec, reversed: boolean) => {
  const meet = (seconds: number): { foot: Vec; slope: number } => {
    const centre = fly(from, speed, seconds);
    const { slope } = ground(centre[2]);
    return { foot: sub(centre, rotate(onSlope(slope, reversed), landing)), slope };
  };
  const flight = search(speed[1] / GRAVITY, LONGEST, (seconds) => {
    const { foot } = meet(seconds);
    return foot[1] > ground(foot[2]).height;
  });
  const { foot: touchdown, slope } = meet(flight);
  const falling: Vec = [0, speed[1] - GRAVITY * flight, speed[2]];
  return {
    falling,
    flown: { flight, touch: Math.ceil(flight * RATE), touchdown, slope, through: (tick: number): Vec => fly(from, speed, tick * TICK) },
  };
};

export const overSnow = (trick: Trick, jump: Jump, { early, leaving, landing }: Stands): Course => {
  const reversed = landsSwitch(trick);
  const on = (x: number, z: number, stands: Vec, backward: boolean): Stand => {
    const { height, slope } = jump.ground(z);
    const aim = onSlope(slope, backward);
    return { aim, centre: add([x, height, z], rotate(aim, stands)) };
  };

  const lipSpeed = speedOver(jump);
  const inrun = [0];
  while (inrun.length <= -EARLIEST) {
    const z = inrun.at(-1)!;
    const { height, slope } = jump.ground(z);
    inrun.push(z - speedAt(lipSpeed, height) * Math.cos(slope) * TICK);
  }
  const before = (tick: number, stands: Vec): Stand => on(0, inrun[-tick]!, stands, trick.switch);

  const from = before(0, leaving).centre;
  const [, up, ahead] = scale(sub(from, before(-1, early).centre), RATE);
  const { falling, flown } = flightOver(jump.ground, from, [0, up, ahead], landing, reversed);

  const { flight, touch, touchdown, slope } = flown;
  const pace = KEPT * dot(falling, [0, Math.sin(slope), Math.cos(slope)]);
  const slid = (z: number, seconds: number): number => z + pace * Math.cos(jump.ground(z).slope) * seconds;
  const runout = [slid(touchdown[2], touch * TICK - flight)];
  while (runout.length < RUNOUT) runout.push(slid(runout.at(-1)!, TICK));

  return {
    ...flown,
    impact: -dot(falling, [0, Math.cos(slope), -Math.sin(slope)]),
    before,
    after: (tick, stands) => on(touchdown[0], runout[tick - touch]!, stands, reversed),
  };
};

export const onBed = (trick: Trick, { leaving, landing }: Stands): Course => {
  const reversed = landsSwitch(trick);
  const bounce = (GRAVITY * mix(1.15, 1.75, clamp((degrees(trick) - 180) / 1260, 0, 1))) / 2;
  const level = { height: 0, slope: 0 };
  const { falling, flown } = flightOver(() => level, [0, leaving[1], 0], [0, bounce, 0], landing, reversed);
  return {
    ...flown,
    impact: SOFT,
    before: (tick) => {
      const time = tick * TICK;
      const gone = -CONTACT - time;
      const rise = gone > 0 ? bounce * gone - (GRAVITY * gone ** 2) / 2 : (bounce / BEAT) * Math.sin(BEAT * time);
      return { aim: onSlope(0, trick.switch), centre: [0, leaving[1] + rise, 0] };
    },
    after: (tick) => {
      const since = tick * TICK - flown.flight;
      const sunk = (falling[1] / BEAT) * Math.sin(BEAT * since) * Math.exp(-SETTLES * since);
      return { aim: onSlope(0, reversed), centre: [0, landing[1] + sunk, 0] };
    },
  };
};
