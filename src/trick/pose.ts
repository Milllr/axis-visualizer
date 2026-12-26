import {
  FORWARD,
  LEFT,
  ORIGIN,
  type Quat,
  RADIANS,
  UP,
  type Vec,
  add,
  clamp,
  compose,
  distance,
  dot,
  facing,
  length,
  mix,
  mixQuat,
  mixVec,
  rotate,
  scale,
  sub,
  turn,
  undo,
  unit,
} from '../math.ts';
import { type Body, CHEST, type Joints, LIMBS, SHOE, SKI, SPAN, STANDING, type Side, assemble, hipOf, on, weigh } from './body.ts';

export interface Leg {
  readonly flex: number;
  readonly knee: number;
  readonly spread: number;
  readonly turn: number;
}

export interface Arm {
  readonly raise: number;
  readonly out: number;
  readonly reach: number;
}

export interface Shape {
  readonly fold: number;
  readonly side: number;
  readonly wind: number;
  readonly legs: Readonly<Record<Side, Leg>>;
  readonly arms: Readonly<Record<Side, Arm>>;
}

export interface Stance {
  readonly hips: number;
  readonly tip: number;
}

export interface Hold {
  readonly hand: Side;
  readonly bone: number;
  readonly at: Vec;
}

const STANCE = 0.15;
const BOOT_LEAN = 13;
const COM_FOLLOWS_HIPS = 0.72;
const SIDES = ['L', 'R'] as const;

const pitch = (degrees: number): Quat => turn(LEFT, degrees * RADIANS);
const swing = (degrees: number): Quat => turn(UP, degrees * RADIANS);
const roll = (degrees: number): Quat => turn(FORWARD, degrees * RADIANS);

const mixLeg = (a: Leg, b: Leg, share: number): Leg => ({
  flex: mix(a.flex, b.flex, share),
  knee: mix(a.knee, b.knee, share),
  spread: mix(a.spread, b.spread, share),
  turn: mix(a.turn, b.turn, share),
});

const mixArm = (a: Arm, b: Arm, share: number): Arm => ({
  raise: mix(a.raise, b.raise, share),
  out: mix(a.out, b.out, share),
  reach: mix(a.reach, b.reach, share),
});

export const mixShape = (a: Shape, b: Shape, share: number): Shape =>
  share === 0
    ? a
    : {
        fold: mix(a.fold, b.fold, share),
        side: mix(a.side, b.side, share),
        wind: mix(a.wind, b.wind, share),
        legs: { L: mixLeg(a.legs.L, b.legs.L, share), R: mixLeg(a.legs.R, b.legs.R, share) },
        arms: { L: mixArm(a.arms.L, b.arms.L, share), R: mixArm(a.arms.R, b.arms.R, share) },
      };

export const mirrored = (shape: Shape): Shape => ({
  fold: shape.fold,
  side: -shape.side,
  wind: -shape.wind,
  legs: { L: shape.legs.R, R: shape.legs.L },
  arms: { L: shape.arms.R, R: shape.arms.L },
});

const joined = (pelvis: Quat, shape: Shape, legs: Readonly<Record<Side, readonly [Quat, Quat, Quat]>>): Quat[] => {
  const half = compose(compose(swing(shape.wind / 2), roll(-shape.side / 2)), pitch(shape.fold / 2));
  const joints = [...STANDING];
  joints[0] = pelvis;
  joints[1] = half;
  joints[2] = half;
  for (const side of SIDES) {
    const { thigh, shin, foot } = LIMBS[side];
    [joints[thigh], joints[shin], joints[foot]] = legs[side];
  }
  return joints;
};

const bend = (from: Vec, to: Vec, upper: number, lower: number, toward: Vec): { joint: Vec; end: Vec } => {
  const span = clamp(distance(from, to), Math.abs(upper - lower) + 0.01, (upper + lower) * 0.999);
  const line = unit(sub(to, from));
  const out = unit(sub(toward, scale(line, dot(toward, line))), FORWARD);
  const along = (span ** 2 + upper ** 2 - lower ** 2) / (2 * span);
  const away = Math.sqrt(Math.max(0, upper ** 2 - along ** 2));
  return { joint: add(from, add(scale(line, along), scale(out, away))), end: add(from, scale(line, span)) };
};

const pointing = (from: Vec, to: Vec, forward: Vec): Quat => facing(sub(from, to), forward);

const sole = (skis: boolean): number => (skis ? SKI : SHOE).sole;

export const soles = (body: Body, skis: boolean): Vec => {
  const under: Vec = [0, sole(skis), 0.03];
  return scale(add(on(body, LIMBS.L.foot, under), on(body, LIMBS.R.foot, under)), 0.5);
};

const plantedLeg = (side: Side, pelvis: Quat, stance: Stance, shift: number, skis: boolean): [Quat, Quat, Quat] => {
  const { out } = LIMBS[side];
  const hip = hipOf(side);
  const level = undo(pelvis);
  const ankle = rotate(level, [out * STANCE, -sole(skis) - stance.hips, -shift]);
  const ahead = rotate(level, [out * 0.12, 0, 1]);
  const { joint: knee, end } = bend(hip, ankle, SPAN.thigh, SPAN.shin, ahead);
  const thigh = pointing(hip, knee, ahead);
  const shin = pointing(knee, end, ahead);
  return [thigh, compose(undo(thigh), shin), compose(undo(shin), level)];
};

export const standing = (shape: Shape, stance: Stance, skis: boolean): Joints => {
  const pelvis = pitch(stance.tip);
  const at = (shift: number): Joints =>
    joined(pelvis, shape, { L: plantedLeg('L', pelvis, stance, shift, skis), R: plantedLeg('R', pelvis, stance, shift, skis) });
  const guess = -0.08;
  const body = assemble(at(guess));
  const ahead = weigh(body, skis).centre[2] - soles(body, skis)[2] - 0.02;
  return at(guess - ahead / COM_FOLLOWS_HIPS);
};

const loose = ({ flex, knee, spread, turn: toes }: Leg, out: number): [Quat, Quat, Quat] => [
  compose(compose(roll(out * spread), pitch(-flex)), swing(out * toes)),
  pitch(knee),
  pitch(-BOOT_LEAN),
];

export const flying = (shape: Shape): Joints =>
  joined(pitch(-0.3 * shape.fold), shape, { L: loose(shape.legs.L, 1), R: loose(shape.legs.R, -1) });

export const mixJoints = (a: Joints, b: Joints, share: number): Joints => a.map((from, bone) => mixQuat(from, b[bone]!, share));

const BEHIND_THE_HEAD = -150;
const OFF_THE_LEG = 0.15;

const armTo = (out: number, [x, y, z]: Vec): Arm => {
  const reach = length([x, y, z]);
  const raise = Math.atan2(z, -y) / RADIANS;
  return { raise: raise < BEHIND_THE_HEAD ? raise + 360 : raise, out: Math.asin((out * x) / reach) / RADIANS, reach };
};

const handAt = (out: number, arm: Arm): Vec => {
  const wide = arm.out * RADIANS;
  const raise = arm.raise * RADIANS;
  return scale([out * Math.sin(wide), -Math.cos(wide) * Math.cos(raise), Math.cos(wide) * Math.sin(raise)], arm.reach);
};

const elbowAt = (out: number, { raise }: Arm): Vec => [out, -Math.sin(raise * RADIANS), -Math.cos(raise * RADIANS)];

const offTheLegs = (body: Body, hand: Vec): Vec =>
  SIDES.reduce((at, side) => {
    const { thigh, shin } = LIMBS[side];
    const hip = body.at[thigh]!;
    const line = sub(body.at[shin]!, hip);
    const from = sub(at, hip);
    const off = sub(from, scale(line, clamp(dot(from, line) / dot(line, line), 0, 1)));
    const inside = OFF_THE_LEG - length(off);
    if (inside <= 0) return at;
    const way = unit(add(off, scale(rotate(body.aim[thigh]!, FORWARD), inside)));
    return add(at, sub(scale(way, OFF_THE_LEG), off));
  }, hand);

const WRAP = 0.45;
const palmTo = ([across, , along]: Vec): Vec => [-across, 0, Math.abs(along) > 0.6 ? -0.05 * Math.sign(along) : 0];

interface Grip {
  readonly foot: Quat;
  readonly at: Vec;
  readonly share: number;
}

const reachFor = (out: number, arm: Arm, grip: Grip | undefined): [Quat, Quat, Quat] => {
  const elbow = elbowAt(out, arm);
  const tips = handAt(out, arm);
  const fingers = unit(grip ? mixVec(unit(tips), rotate(grip.foot, [0, -1, 0]), WRAP * grip.share) : tips);
  const wrist = sub(tips, scale(fingers, SPAN.hand));
  const ahead = sub(scale(wrist, dot(elbow, wrist) / dot(wrist, wrist)), elbow);
  const { joint, end } = bend(ORIGIN, wrist, SPAN.arm, SPAN.forearm, elbow);
  const upper = pointing(ORIGIN, joint, ahead);
  const lower = pointing(joint, end, ahead);
  const hand = pointing(end, tips, ahead);
  const [x, , z] = grip ? rotate(compose(undo(hand), grip.foot), palmTo(grip.at)) : FORWARD;
  const rolled = compose(hand, turn(UP, Math.atan2(x, z) * (grip?.share ?? 0)));
  return [upper, compose(undo(upper), lower), compose(undo(lower), rolled)];
};

export const withArms = (joints: Joints, arms: Shape['arms'], holds: readonly Hold[], held: number): Joints => {
  const body = assemble(joints);
  const chest = body.aim[CHEST]!;
  const armed = [...joints];
  for (const side of SIDES) {
    const { out, arm, forearm, hand } = LIMBS[side];
    const hold = held > 0 ? holds.find((each) => each.hand === side) : undefined;
    const shoulder = body.at[arm]!;
    const inward = (point: Vec): Arm => armTo(out, rotate(undo(chest), sub(point, shoulder)));
    const free = inward(offTheLegs(body, add(shoulder, rotate(chest, handAt(out, arms[side])))));
    [armed[arm], armed[forearm], armed[hand]] = hold
      ? reachFor(out, mixArm(free, inward(on(body, hold.bone, hold.at)), held), { foot: compose(undo(chest), body.aim[hold.bone]!), at: hold.at, share: held })
      : reachFor(out, free, undefined);
  }
  return armed;
};
