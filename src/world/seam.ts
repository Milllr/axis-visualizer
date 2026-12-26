import { RADIANS, type Vec, clamp, mix, ramp } from '../math.ts';
import { jumpOf } from '../trick/jump.ts';
import type { Take } from '../trick/take.ts';
import { HALF_TALL, NEAR, type Sight, outFrom } from './camera.ts';
import { BANK, BENEATH, groundOf } from './floor.ts';
import { rimOf } from './hill.ts';
import { type Pair, project } from './matrix.ts';

const APART = 1.07;
const LOOKS = Array.from({ length: 72 }, (_, i) => 1.5 * APART ** i);
const CONTENDER = 0.08;
const CLOSER = 5;
const TRIES = 2;
const LEAST_GIVE = 0.15;
const ROLLED = 0.8;
const ALOFT = 2;
const CLOSE_BY = 60;
const UNSEEN = -9;
const DEEPEST = 500;
const MOST_MOVED = 1.5;
const OUT_OF_SIGHT = [1, 1.5] as const;
const HOLDS = { edge: 0.1, skis: 0.5, around: 4 } as const;

type Look = readonly [height: number, deep: number, drop: number];
type Rise = (deep: number) => number;

export interface Ridge {
  readonly looks: readonly Look[];
  readonly exactly: (rise: Rise) => Look;
}

const higher = (one: Look, other: Look): Look => (other[0] > one[0] ? other : one);

export const ridgeAt = (take: Take, { eye, from: { yaw, pitch } }: Sight, across: number, lift: number, rider: number): Ridge => {
  const ground = groundOf(take);
  const [out, , side] = outFrom({ yaw, pitch: 0 });
  const [dive, level] = [Math.sin(pitch * RADIANS), Math.cos(pitch * RADIANS)];
  const lookAt = (far: number, guess: number): Look => {
    const aside = across * HALF_TALL * (far * level - guess * dive);
    const drop = Math.max(-DEEPEST - far, ground(eye[0] - far * out + aside * side, eye[2] - far * side - aside * out) - BENEATH - eye[1]);
    const deep = far * level - drop * dive;
    return [deep < NEAR ? UNSEEN : (far * dive + drop * level) / (deep * HALF_TALL) - lift, deep, drop];
  };
  const banks = [BANK, -BANK].map((bank) => (bank - eye[0]) / (across * HALF_TALL * level * side - out)).filter((far) => far > 0);
  const farther = Math.max(1, rider / CLOSE_BY);
  const fars = [...LOOKS.map((far) => far * farther), ...banks].toSorted((a, b) => a - b);
  let last = 0;
  const looks = fars.map((far) => {
    const look = lookAt(far, last);
    last = look[2];
    return look;
  });

  const raised = ([height, deep, drop]: Look, rise: Rise): Look => [height + rise(deep), deep, drop];
  const exactly = (rise: Rise): Look => {
    const seen = looks.map((look) => raised(look, rise));
    const highest = seen.reduce(higher);
    const isCrest = ([height]: Look, i: number): boolean => height > highest[0] - CONTENDER && height >= (seen[i - 1]?.[0] ?? height) && height >= (seen[i + 1]?.[0] ?? height);
    return seen.reduce((best, look, i) => {
      if (!isCrest(look, i)) return best;
      let [top, at, step] = [look, fars[i]!, (fars[i]! * (APART - 1)) / 2];
      for (let k = 0; k < CLOSER; k++, step /= 2) {
        const middle = at;
        for (const far of [middle - step, middle + step]) {
          const closer = raised(lookAt(far, top[2]), rise);
          if (closer[0] > top[0]) [top, at] = [closer, far];
        }
      }
      return higher(best, top);
    }, highest);
  };
  return { looks, exactly };
};

const smooth = (value: number, from: number, to: number): number => {
  const share = clamp((value - from) / (to - from), 0, 1);
  return share * share * (3 - 2 * share);
};

const unsmooth = (share: number): number => 0.5 - Math.sin(Math.asin(1 - 2 * share) / 3);

export interface Shift {
  readonly move: number;
  readonly over: number;
}
export type Shifts = readonly [left: Shift, right: Shift];
export const UNMOVED: Shift = { move: 0, over: 1 };

type Side = readonly [ridge: Ridge, rider: number];

const lowestFor = ([{ looks }, rider]: Side, height: number): number => {
  const free = rider + HOLDS.around;
  const near = looks.filter(([, deep]) => deep < free);
  return height - Math.min(...near.map(([top, deep]) => Math.max(0, height - top) / (1 - smooth(deep, rider, free))));
};

const overFor = ([{ looks }, rider]: Side, [height, crest]: Look, level: number): number => {
  if (level >= height) return HOLDS.around;
  const reaches = looks.flatMap(([top, deep]) => (top > level && deep > rider ? [(deep - rider) / unsmooth((top - level) / (height - level))] : []));
  return Math.max(HOLDS.around, Math.min(crest - rider, ...reaches));
};

const shiftTo = (level: number, side: Side, crest: Look): Shift => {
  const [{ looks, exactly }, rider] = side;
  const over = overFor(side, crest, level);
  const share = (deep: number): number => smooth(deep, rider, rider + over);
  const bounded = (move: number): number => clamp(move, -MOST_MOVED, MOST_MOVED);
  let move = bounded(Math.min(MOST_MOVED, ...looks.flatMap(([top, deep]) => (deep > rider ? [(level - top) / share(deep)] : []))));
  for (let k = 0; k < TRIES; k++) {
    const [now, deep] = exactly((at) => move * share(at));
    move = bounded(move + (level - now) / Math.max(LEAST_GIVE, share(deep)));
  }
  return { move, over };
};

export interface Seam {
  readonly level: number;
  readonly shifts: Shifts;
}
export const meeting = (one: Side, other: Side): Seam => {
  const [left, right] = [one[0].exactly(() => 0), other[0].exactly(() => 0)];
  const level = Math.max((left[0] + right[0]) / 2, lowestFor(one, left[0]), lowestFor(other, right[0]));
  const seen = 1 - ramp(Math.min(left[0], right[0]), ...OUT_OF_SIGHT);
  const shown = ({ move, over }: Shift): Shift => ({ move: move * seen, over });
  return { level, shifts: [shown(shiftTo(level, one, left)), shown(shiftTo(level, other, right))] };
};

export interface Joint {
  readonly border: number;
  readonly shoulder: number;
  readonly rider: number;
}
export const jointOf = (width: number, over: number, rider: number): Joint => {
  const own = (width - over) / width;
  return { border: 2 * own - 1, shoulder: own, rider };
};
export const joined = ([left, right]: Shifts, { border, shoulder, rider }: Joint, x: number): Rise => (deep) => {
  const reach = mix(HOLDS.skis, shoulder, smooth(deep, rider, rider + HOLDS.around));
  const moved = ({ move, over }: Shift, inside: number): number => move * smooth(deep, rider, rider + over) * (1 - smooth(inside, HOLDS.edge, reach));
  return moved(left, 1 + x) + moved(right, border - x);
};
export const HELD = { AT_EDGE: HOLDS.edge, AT_SKIS: HOLDS.skis, AROUND: HOLDS.around } as const;

export interface Roll {
  readonly starts: number;
  readonly top: number;
  readonly slope: number;
  readonly curve: number;
  readonly level: number;
  readonly tilt: number;
}

export const flat = (way: 1 | -1, wide = 0): Roll => ({ starts: way * (1 - wide), top: ALOFT, slope: 0, curve: 0, level: ALOFT, tilt: 0 });

export const rollOff = (table: number, { view }: Sight, way: 1 | -1, wide: number, risen: (x: number) => Rise, [level, end]: Pair): Roll => {
  const inner = 1 - wide;
  const tilt = (end - level) / wide;
  const rim = rimOf(jumpOf(table)).map((point): Vec => {
    const [x, y, deep] = project(view, point);
    return [way * x, y + risen(x)(deep), deep];
  });
  const crossings = rim.slice(1).flatMap(([x, y, deep], i) => {
    const [lastX, lastY, lastDeep] = rim[i]!;
    if (x > inner === lastX > inner || Math.min(deep, lastDeep) < NEAR) return [];
    const slope = (y - lastY) / (x - lastX);
    return [{ top: y + (inner - x) * slope, slope }];
  });
  if (!crossings.length) return { starts: way * inner, top: -ALOFT, slope: 0, curve: 0, level, tilt };
  const highest = crossings.reduce((best, one) => (one.top > best.top ? one : best));
  const reach = ROLLED * wide;
  return { starts: way * inner, ...highest, curve: (highest.top - level + (highest.slope - tilt) * reach) / reach ** 2, level, tilt };
};
