import { RADIANS, type Vec, clamp, mix, ramp } from '../math.ts';

export const GRAVITY = 9.81;
const STEP = 0.1;
const DRAG = 0.93;

interface Ground {
  readonly height: number;
  readonly slope: number;
}

export interface Jump {
  readonly table: number;
  readonly lip: number;
  readonly takeoff: number;
  readonly foot: number;
  readonly from: number;
  readonly to: number;
  readonly ground: (z: number) => Ground;
}

const shape = (table: number): Jump => {
  const takeoff = clamp(27 + table * 0.28, 28, 34) * RADIANS;
  const landing = clamp(29 + table * 0.25, 30, 36) * RADIANS;
  const lip = 1.1 + table * 0.075;
  const inrun = -22 * RADIANS;
  const radius = 7 + table * 0.5;
  const curve = radius * (Math.sin(takeoff) - Math.sin(inrun));
  const kick = 1.2 + table * 0.04;
  const foot = -(kick + radius * Math.sin(takeoff));
  const from = -(kick + curve + 34);
  const hill = 26 + table * 1.6;
  const to = table + hill + 70;
  const deck = -3 * RADIANS;
  const flats = -9 * RADIANS;

  const slopeAt = (z: number): number => {
    if (z < -kick - curve) return inrun;
    if (z < -kick) return Math.asin(clamp(Math.sin(inrun) + (z + kick + curve) / radius, -1, 1));
    if (z <= 0) return takeoff;
    if (z < table - 1.5) return deck;
    if (z < table + 2) return mix(deck, -landing, ramp(z, table - 1.5, table + 2));
    return mix(-landing, flats, ramp(z, table + hill, table + hill + 34));
  };

  const walk = (way: 1 | -1, far: number, start: number): Float64Array => {
    const heights = new Float64Array(Math.ceil(far / STEP) + 1).fill(start);
    for (let i = 1; i < heights.length; i++) heights[i] = heights[i - 1]! + way * Math.tan(slopeAt(way * (i - 0.5) * STEP)) * STEP;
    return heights;
  };
  const uphill = walk(-1, -from, 0);
  const downhill = walk(1, to, -lip);
  const read = (heights: Float64Array, far: number): number => {
    const i = Math.min(Math.floor(far / STEP), heights.length - 2);
    return mix(heights[i]!, heights[i + 1]!, far / STEP - i);
  };

  return {
    table,
    lip,
    takeoff,
    foot,
    from,
    to,
    ground: (z) => ({ slope: slopeAt(z), height: z > 0 ? read(downhill, z) : read(uphill, -z) }),
  };
};

const shaped = new Map<number, Jump>();
export const jumpOf = (table: number): Jump => {
  const jump = shaped.get(table) ?? shape(table);
  shaped.set(table, jump);
  return jump;
};

export const jumpFor = (degrees: number): Jump =>
  jumpOf(Math.round(6 + 19 * ((degrees - 180) / 1620) ** 0.85));

export const speedOver = (jump: Jump): number => {
  const past = jump.table + 2.5 + jump.table * 0.1;
  const drop = -jump.ground(past).height;
  return Math.sqrt((GRAVITY * past ** 2) / (2 * Math.cos(jump.takeoff) ** 2 * (past * Math.tan(jump.takeoff) + drop)));
};

export const speedAt = (lipSpeed: number, height: number): number =>
  Math.sqrt(Math.max(4, lipSpeed ** 2 - 2 * GRAVITY * DRAG * height));

export const fly = (from: Vec, speed: Vec, seconds: number): Vec => [
  from[0] + speed[0] * seconds,
  from[1] + speed[1] * seconds - (GRAVITY * seconds ** 2) / 2,
  from[2] + speed[2] * seconds,
];
