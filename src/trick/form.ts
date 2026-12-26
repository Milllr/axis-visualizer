import { type Vec, clamp, mix, ramp } from '../math.ts';
import type { Axis } from './axis.ts';
import { LIMBS, SHOE, SKI, type Side, skiShape } from './body.ts';
import { type Grab, type Trick, degrees, kindOf } from './language.ts';
import { type Arm, type Hold, type Leg, type Shape, type Stance, mirrored, mixShape } from './pose.ts';

export interface Moment {
  readonly time: number;
  readonly air: number;
  readonly since: number;
  readonly impact: number;
  readonly carried: Vec;
}

const leg = (flex: number, knee: number, spread = 6, turn = 5): Leg => ({ flex, knee, spread, turn });
const arm = (raise: number, out: number, reach: number): Arm => ({ raise, out, reach });
const pair = <Limb>(each: Limb): Record<Side, Limb> => ({ L: each, R: each });

const RIDE: Shape = { fold: 30, side: 0, wind: 0, legs: pair(leg(40, 48)), arms: pair(arm(54, 18, 0.44)) };
const shape = (parts: Partial<Shape>): Shape => ({ ...RIDE, ...parts });

interface Throw {
  readonly spin: Shape;
  readonly front: Shape;
  readonly back: Shape;
  readonly drop: Shape;
}

const WOUND: Throw = {
  spin: shape({ fold: 46, wind: -46, arms: { L: arm(68, -21, 0.47), R: arm(-22, 39, 0.37) } }),
  front: shape({ fold: 28, arms: pair(arm(140, 10, 0.39)) }),
  back: shape({ fold: 52, arms: pair(arm(-24, 11, 0.57)) }),
  drop: shape({ fold: 38, side: -14, arms: { L: arm(140, 40, 0.26), R: arm(26, 16, 0.4) } }),
};
const THROWN: Throw = {
  spin: shape({ fold: 10, wind: 36, legs: pair(leg(12, 18)), arms: { L: arm(-53, 47, 0.31), R: arm(81, -28, 0.47) } }),
  front: shape({ fold: 58, legs: pair(leg(20, 22)), arms: pair(arm(68, 1, 0.5)) }),
  back: shape({ fold: -14, legs: pair(leg(2, 18)), arms: pair(arm(152, 4, 0.4)) }),
  drop: shape({ fold: 8, side: 34, legs: pair(leg(10, 16)), arms: { L: arm(8, 14, 0.55), R: arm(168, 24, 0.37) } }),
};
const TIGHT: Throw = {
  spin: shape({ fold: 18, wind: 8, arms: { L: arm(58, -4, 0.32), R: arm(50, -7, 0.34) } }),
  front: shape({ fold: 48, arms: pair(arm(47, 1, 0.51)) }),
  back: shape({ fold: 30, arms: pair(arm(44, 1, 0.51)) }),
  drop: shape({ fold: 14, side: 10, arms: pair(arm(49, 48, 0.34)) }),
};
const OPEN = shape({ fold: 24, legs: pair(leg(32, 34)), arms: pair(arm(75, 50, 0.4)) });
const TOUCH = shape({ fold: 8, legs: pair(leg(30, 40)), arms: pair(arm(72, 40, 0.46)) });
const SOAK = shape({ fold: 26, arms: pair(arm(64, 42, 0.5)) });

const weave = ({ felt, drop }: Axis, shapes: Throw): Shape => {
  const tipped = mixShape(shapes.spin, drop[2] > 0 ? shapes.front : shapes.back, drop[2] ** 2 / Math.max(1e-9, felt[1] ** 2 + drop[2] ** 2));
  return mixShape(tipped, drop[0] > 0 ? shapes.drop : mirrored(shapes.drop), drop[0] ** 2);
};

type Edge = 'outside' | 'inside';
interface Reach {
  readonly holds: readonly { along: number; edge: Edge; crosses: boolean; far: boolean }[];
  readonly body: Shape;
}

const hold = (along: number, edge: Edge, crosses: boolean, far = false): Reach['holds'][number] => ({
  along,
  edge,
  crosses,
  far,
});

const REACHES: Record<Exclude<Grab, 'none'>, Reach> = {
  safety: {
    holds: [hold(0.04, 'outside', false)],
    body: shape({
      fold: 64,
      side: -27,
      legs: { L: leg(108, 122, 8, 4), R: leg(126, 129, 11, -1) },
      arms: { L: arm(96, 64, 0.3), R: arm(35, 11, 0.55) },
    }),
  },
  mute: {
    holds: [hold(0.24, 'outside', true)],
    body: shape({
      fold: 70,
      side: -13,
      wind: 36,
      legs: { L: leg(130, 135, -1, 4), R: leg(90, 125, -1, 1) },
      arms: { L: arm(138, 82, 0.31), R: arm(43, -8, 0.61) },
    }),
  },
  tail: {
    holds: [hold(-0.5, 'outside', false)],
    body: shape({
      fold: 6,
      side: -22,
      wind: -28,
      legs: { L: leg(22, 104, 4, -4), R: leg(21, 111, 4, -4) },
      arms: { L: arm(112, 45, 0.35), R: arm(-19, 15, 0.6) },
    }),
  },
  japan: {
    holds: [hold(-0.1, 'inside', true)],
    body: shape({
      fold: 47,
      side: -34,
      wind: -9,
      legs: { L: leg(65, 134, -9, 35), R: leg(58, 12, 6, 4) },
      arms: { L: arm(136, 60, 0.31), R: arm(1, 16, 0.57) },
    }),
  },
  truck: {
    holds: [hold(0.44, 'outside', false), hold(0.44, 'outside', false, true)],
    body: shape({ fold: 63, legs: pair(leg(123, 25, 1, -2)), arms: pair(arm(74, 6, 0.53)) }),
  },
  blunt: {
    holds: [hold(-0.84, 'outside', false)],
    body: shape({
      fold: -12,
      side: -16,
      wind: -34,
      legs: { L: leg(12, 78, 4, -4), R: leg(5, 88, 4, -6) },
      arms: { L: arm(116, 44, 0.36), R: arm(-19, 15, 0.6) },
    }),
  },
  critical: {
    holds: [hold(0.24, 'inside', true)],
    body: shape({
      fold: 74,
      side: -12,
      wind: 28,
      legs: { L: leg(126, 115, 7, 8), R: leg(107, 116, 10, 3) },
      arms: { L: arm(124, 78, 0.3), R: arm(43, -8, 0.61) },
    }),
  },
  stale: {
    holds: [hold(-0.42, 'outside', true)],
    body: shape({
      fold: 6,
      side: -20,
      wind: -40,
      legs: { L: leg(26, 120, -2, 12), R: leg(30, 100, 6, 2) },
      arms: { L: arm(101, 42, 0.37), R: arm(-24, 10, 0.61) },
    }),
  },
  cuban: {
    holds: [hold(-0.84, 'outside', true)],
    body: shape({
      fold: -10,
      side: -14,
      wind: -44,
      legs: { L: leg(7, 91, -4, 9), R: leg(15, 77, 6, -1) },
      arms: { L: arm(109, 41, 0.38), R: arm(-24, 10, 0.61) },
    }),
  },
  nose: {
    holds: [hold(0.8, 'outside', false)],
    body: shape({
      fold: 52,
      side: 3,
      wind: 16,
      legs: { L: leg(92, 46, 6, 2), R: leg(110, 8, 3, 4) },
      arms: { L: arm(116, 67, 0.31), R: arm(74, 6, 0.53) },
    }),
  },
};

const onSki = (across: number, along: number): Vec => {
  const { halfWidth, rise } = skiShape(along);
  return [across * halfWidth, SKI.sole + 0.012 + rise, along + SKI.mount];
};
const onShoe = (across: number, along: number): Vec => [
  across * SHOE.halfWidth,
  SHOE.sole + 0.02,
  SHOE.ahead + (along / SKI.length) * SHOE.length,
];

const holdsOf = (trick: Trick, skis: boolean): readonly Hold[] => {
  if (trick.grab === 'none') return [];
  const near: Side = trick.lead ? 'L' : 'R';
  const other: Record<Side, Side> = { L: 'R', R: 'L' };
  return REACHES[trick.grab].holds.map(({ far, crosses, along, edge }) => {
    const hand = far ? other[near] : near;
    const { out, foot } = LIMBS[crosses ? other[hand] : hand];
    return { hand, bone: foot, at: (skis ? onSki : onShoe)(edge === 'outside' ? out : -out, along) };
  });
};

const HEELS_UP = 35;
const BEHIND = -0.3;

const bodyFor = ({ holds, body }: Reach, lead: boolean, skis: boolean): Shape => {
  const higher = (limb: Leg): Leg => ({ ...limb, knee: limb.knee + HEELS_UP });
  const toHeels = !skis && holds.some(({ along }) => along < BEHIND);
  const reaching = toHeels ? { ...body, legs: { L: higher(body.legs.L), R: higher(body.legs.R) } } : body;
  return lead ? mirrored(reaching) : reaching;
};

const TALL = 0.985;
const POP = 0.13;
const FOLLOW_THROUGH = 0.13;
const MOST_CARRIED = 620;

export interface Form {
  readonly planted: (at: Moment) => number;
  readonly ground: (at: Moment) => { shape: Shape; stance: Stance };
  readonly air: (at: Moment) => Shape;
  readonly holds: readonly Hold[];
  readonly held: (at: Moment) => number;
  readonly lead: (at: Pick<Moment, 'time' | 'air'>) => { yaw: number; nod: number };
}

export const formOf = (trick: Trick, axis: Axis, skis: boolean): Form => {
  const size = clamp(degrees(trick) / 720, 0.5, 2);
  const depth = clamp(0.62 + 0.36 * size, 0.75, 1.3);
  const start = -(0.55 + 0.2 * size);
  const lower = skis ? 0 : 0.043;
  const wound = mixShape(RIDE, weave(axis, WOUND), depth);
  const thrown = weave(axis, THROWN);
  const { tuck } = kindOf(trick.family);
  const tight: Shape = { ...weave(axis, TIGHT), legs: pair(leg(mix(22, 116, tuck), mix(34, 122, tuck))) };
  const holds = holdsOf(trick, skis);
  const reach = trick.grab === 'none' ? tight : bodyFor(REACHES[trick.grab], trick.lead, skis);
  const upright = axis.felt[1] ** 2;
  const throwing = (time: number): number => ramp(time, -POP + 0.01, 0.1);
  const held = ({ air }: Moment): number => (holds.length ? ramp(air, 0.14, 0.34) * (1 - ramp(air, 0.6, 0.74)) : 0);

  return {
    holds,
    held,
    planted: ({ time, air, since }) => (since >= 0 || time <= 0 ? 1 : Math.max(1 - ramp(time, 0, 0.17), ramp(air, 0.82, 1))),
    ground: ({ time, air, since, impact, carried }) => {
      if (since >= 0) {
        const drop = 0.33 * clamp(impact / 5, 0.25, 1.05);
        const falling = impact * since * Math.exp((-since * Math.max(impact, 0.5)) / (drop * Math.E));
        const settled = mixShape(mixShape(TOUCH, SOAK, ramp(since, 0, 0.18)), RIDE, ramp(since, 0.3, 1.05));
        const follow = since * Math.exp(-since / FOLLOW_THROUGH);
        return {
          shape: {
            ...settled,
            fold: settled.fold + clamp(carried[0], -MOST_CARRIED, MOST_CARRIED) * follow,
            wind: settled.wind + clamp(carried[1], -MOST_CARRIED, MOST_CARRIED) * follow,
            side: settled.side - clamp(carried[2], -MOST_CARRIED, MOST_CARRIED) * follow,
          },
          stance: { hips: mix(0.86, 0.85, ramp(since, 0.2, 0.8)) - lower - falling, tip: mix(8, 20, ramp(since, 0, 0.3)) },
        };
      }
      if (air > 0.5) return { shape: TOUCH, stance: { hips: 0.86 - lower, tip: 8 } };
      const winding = ramp(time, start, -POP - 0.06);
      const pop = clamp((time + POP) / POP, 0, 1);
      return {
        shape: mixShape(mixShape(RIDE, wound, winding), thrown, throwing(time)),
        stance: {
          hips: mix(0.85 - 0.13 * depth * winding, TALL, pop * pop * (2.2 - 1.2 * pop)) - lower,
          tip: mix(mix(20, 30, winding), 4, ramp(time, -POP, 0)),
        },
      };
    },
    air: (at) => {
      const { time, air } = at;
      const gathered = mixShape(thrown, tight, ramp(air, 0.04, 0.27));
      const grabbed = mixShape(gathered, reach, held(at));
      const landed = mixShape(mixShape(grabbed, OPEN, ramp(air, 0.62, 0.86)), TOUCH, ramp(air, 0.86, 1));
      const leads = 14 * upright * (ramp(air, 0.55, 0.75) - ramp(air, 0.8, 1));
      const begun = mixShape(wound, thrown, throwing(time));
      const now = mixShape(begun, landed, ramp(time, 0, 0.1));
      return { ...now, wind: now.wind + leads };
    },
    lead: ({ time, air }) => {
      const turning = ramp(time, -0.16, 0.12) * (1 - ramp(air, 0.8, 1));
      return { yaw: 58 * axis.felt[1] * turning, nod: (axis.drop[2] > 0 ? 22 : 34) * axis.drop[2] * turning };
    },
  };
};
