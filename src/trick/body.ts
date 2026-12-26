import { LEFT, type Quat, STILL, UP, type Vec, add, clamp, compose, dot, mix, rotate } from '../math.ts';

export const BONES = [
  'pelvis',
  'waist',
  'chest',
  'head',
  'armL',
  'forearmL',
  'handL',
  'thighL',
  'shinL',
  'footL',
  'armR',
  'forearmR',
  'handR',
  'thighR',
  'shinR',
  'footR',
] as const;

export type Side = 'L' | 'R';
const PELVIS = 0;
const WAIST = 1;
export const CHEST = 2;
export const HEAD = 3;
export const LIMBS = {
  L: { out: 1, arm: 4, forearm: 5, hand: 6, thigh: 7, shin: 8, foot: 9 },
  R: { out: -1, arm: 10, forearm: 11, hand: 12, thigh: 13, shin: 14, foot: 15 },
} as const;
export const opposite = (bone: number): number => (bone < 4 ? bone : bone < 10 ? bone + 6 : bone - 6);

export type Joints = readonly Quat[];

const KILOS = 78;
const metres = (deLevaMillimetres: number): number => (deLevaMillimetres / 1000) * (1.8 / 1.741);

export const SPAN = {
  hip: 0.095,
  shoulder: 0.19,
  pelvis: metres(145.7),
  waist: metres(215.5),
  chest: metres(170.7),
  neck: 0.074,
  head: metres(203.3),
  arm: metres(281.7),
  forearm: metres(268.9),
  hand: metres(86.2),
  thigh: metres(422.2),
  shin: metres(434),
  ankle: 0.085,
  foot: metres(258.1),
} as const;

export const SKI = { length: 1.78, underfoot: 0.092, tip: 0.124, sole: -0.128, mount: -0.02 } as const;
export const SHOE = { halfWidth: 0.05, sole: -SPAN.ankle, length: 0.28, ahead: 0.05 } as const;
const WIDEST = SKI.length * 0.42;
const CURLS_FROM = SKI.length * 0.36;
const CURL = 0.09;
const ROUND = 0.12;

export const skiShape = (along: number): { halfWidth: number; rise: number } => {
  const from = Math.abs(along);
  return {
    halfWidth: (mix(SKI.underfoot, SKI.tip, clamp(from / WIDEST, 0, 1) ** 2) / 2) * Math.sqrt(1 - clamp((from - SKI.length / 2) / ROUND + 1, 0, 1) ** 2.5),
    rise: CURL * clamp((from - CURLS_FROM) / (SKI.length / 2 - CURLS_FROM), 0, 1) ** 2,
  };
};

interface Segment {
  readonly parent: number;
  readonly at: Vec;
  readonly mass: number;
  readonly centre: Vec;
  readonly inertia: Vec;
}

const segment = (parent: number, at: Vec, massShare: number, span: number, centre: Vec, [ahead, across, along]: Vec): Segment => {
  const mass = massShare * KILOS;
  const swing = (radius: number): number => mass * (radius * span) ** 2;
  return { parent, at, mass, centre, inertia: [swing(across), swing(along), swing(ahead)] };
};

const limbs = ({ out, arm, forearm, thigh, shin }: (typeof LIMBS)[Side]): Segment[] => [
  segment(CHEST, [out * SPAN.shoulder, SPAN.chest - 0.03, -0.01], 0.0271, SPAN.arm, [0, -0.5772 * SPAN.arm, 0], [0.285, 0.269, 0.158]),
  segment(arm, [0, -SPAN.arm, 0], 0.0162, SPAN.forearm, [0, -0.4574 * SPAN.forearm, 0], [0.276, 0.265, 0.121]),
  segment(forearm, [0, -SPAN.forearm, 0], 0.0061, SPAN.hand, [0, -0.79 * SPAN.hand, 0], [0.628, 0.513, 0.401]),
  segment(PELVIS, [out * SPAN.hip, 0, 0], 0.1416, SPAN.thigh, [0, -0.4095 * SPAN.thigh, 0], [0.329, 0.329, 0.149]),
  segment(thigh, [0, -SPAN.thigh, 0], 0.0433, SPAN.shin, [0, -0.4459 * SPAN.shin, 0], [0.255, 0.249, 0.103]),
  segment(shin, [0, -SPAN.shin, 0], 0.0137, SPAN.foot, [0, -0.05, 0.05], [0.124, 0.257, 0.245]),
];

const SEGMENTS: readonly Segment[] = [
  segment(-1, [0, 0, 0], 0.1117, SPAN.pelvis, [0, 0.3885 * SPAN.pelvis, 0], [0.615, 0.551, 0.587]),
  segment(PELVIS, [0, SPAN.pelvis, 0], 0.1633, SPAN.waist, [0, 0.5498 * SPAN.waist, 0], [0.482, 0.383, 0.468]),
  segment(WAIST, [0, SPAN.waist, 0], 0.1596, SPAN.chest, [0, 0.7001 * SPAN.chest, 0], [0.716, 0.454, 0.659]),
  segment(CHEST, [0, SPAN.chest, 0], 0.0694, SPAN.head, [0, SPAN.neck + 0.4024 * SPAN.head, 0.02], [0.362, 0.376, 0.312]),
  ...limbs(LIMBS.L),
  ...limbs(LIMBS.R),
];

const SKI_KILOS = 1.95;
const BOOT_AND_BINDING_KILOS = 3;
const skiSwing = (SKI_KILOS * SKI.length ** 2) / 12 + 0.03;
const GEAR = { mass: SKI_KILOS + BOOT_AND_BINDING_KILOS, centre: [0, -0.07, 0.02], inertia: [skiSwing, skiSwing, 0.02] } as const;

export const STANDING: Joints = SEGMENTS.map(() => STILL);
export const hipOf = (side: Side): Vec => SEGMENTS[LIMBS[side].thigh]!.at;

export interface Body {
  readonly at: readonly Vec[];
  readonly aim: readonly Quat[];
}

export const assemble = (joints: Joints): Body => {
  const at: Vec[] = [];
  const aim: Quat[] = [];
  SEGMENTS.forEach((part, bone) => {
    const root = part.parent < 0;
    aim.push(root ? joints[bone]! : compose(aim[part.parent]!, joints[bone]!));
    at.push(root ? part.at : add(at[part.parent]!, rotate(aim[part.parent]!, part.at)));
  });
  return { at, aim };
};

export const on = (body: Body, bone: number, local: Vec): Vec => add(body.at[bone]!, rotate(body.aim[bone]!, local));

export interface Weight {
  readonly centre: Vec;
  readonly inertia: (axis: Vec) => number;
}

export const weigh = (body: Body, skis: boolean): Weight => {
  let [mass, x, y, z, xx, yy, zz, xy, xz, yz] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const lengthen = (by: number, [a, b, c]: Vec): void => {
    xx += by * a * a;
    yy += by * b * b;
    zz += by * c * c;
    xy += by * a * b;
    xz += by * a * c;
    yz += by * b * c;
  };
  const put = (bone: number, { mass: m, centre, inertia: [across, along, ahead] }: { mass: number; centre: Vec; inertia: Vec }): void => {
    const at = on(body, bone, centre);
    const round = ahead + m * dot(at, at);
    mass += m;
    x += m * at[0];
    y += m * at[1];
    z += m * at[2];
    xx += round;
    yy += round;
    zz += round;
    lengthen(-m, at);
    lengthen(across - ahead, rotate(body.aim[bone]!, LEFT));
    lengthen(along - ahead, rotate(body.aim[bone]!, UP));
  };
  SEGMENTS.forEach((part, bone) => {
    put(bone, part);
  });
  if (skis) {
    put(LIMBS.L.foot, GEAR);
    put(LIMBS.R.foot, GEAR);
  }
  const centre: Vec = [x / mass, y / mass, z / mass];
  return {
    centre,
    inertia: ([a, b, c]) => {
      const whole = xx * a * a + yy * b * b + zz * c * c + 2 * (xy * a * b + xz * a * c + yz * b * c);
      const along = dot(centre, [a, b, c]);
      return whole - mass * (dot(centre, centre) - along ** 2);
    },
  };
};
