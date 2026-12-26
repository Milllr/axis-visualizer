import {
  LEFT,
  ORIGIN,
  type Quat,
  RADIANS,
  STILL,
  UP,
  type Vec,
  add,
  clamp,
  compose,
  mix,
  mixQuat,
  ramp,
  rotate,
  scale,
  spun,
  sub,
  undo,
  unit,
} from '../math.ts';
import { type Axis, axisOf } from './axis.ts';
import { BONES, CHEST, HEAD, type Joints, SKI, assemble, opposite, weigh } from './body.ts';
import { EARLIEST, RATE, RUNOUT, TICK, onBed, overSnow } from './course.ts';
import { type Form, type Moment, formOf } from './form.ts';
import { gazer } from './gaze.ts';
import { jumpFor, jumpOf } from './jump.ts';
import { type Trick, degrees, kindOf } from './language.ts';
import { flying, mixJoints, soles, standing, withArms } from './pose.ts';

export type Place = 'snow' | 'trampoline';

const BONE = 7;
export const SKELETON = BONES.length * BONE;
const CROWN: Vec = [0, 0.2, 0];

export interface Take {
  readonly trick: Trick;
  readonly place: Place;
  readonly table: number;
  readonly start: number;
  readonly flight: number;
  readonly end: number;
  readonly count: number;
  readonly momentum: Vec;
  readonly touchdown: Vec;
  readonly top: number;
  readonly aims: Float32Array;
  readonly centres: Float32Array;
  readonly crowns: Float32Array;
  readonly spins: Float32Array;
  readonly beds: Float32Array;
  readonly bones: Float32Array;
}

export interface Frame {
  time: number;
  centre: Vec;
  speed: Vec;
  aim: Quat;
  spin: Vec;
  bed: number;
  flex: number;
  readonly bones: Float32Array;
}

export const newFrame = (): Frame => ({
  time: 0,
  centre: [0, 0, 0],
  speed: [0, 0, 0],
  aim: STILL,
  spin: [0, 0, 0],
  bed: 0,
  flex: 0,
  bones: new Float32Array(SKELETON),
});

interface Pose {
  readonly joints: Joints;
  readonly centre: Vec;
  readonly stands: Vec;
  readonly over: number;
  readonly about: number;
}

const sumOf = (angles: readonly number[]): number => angles.reduce((sum, angle) => sum + angle, 0);

const poser = ({ felt, twists }: Axis, form: Form, skis: boolean): ((at: Moment) => Pose) => {
  const across = unit([felt[0], 0, felt[2]], LEFT);
  const twisting = sumOf(twists) > 0;
  return (at) => {
    const planted = form.planted(at);
    const low = planted > 0 ? form.ground(at) : null;
    const high = planted < 1 ? form.air(at) : null;
    const grounded = low && standing(low.shape, low.stance, skis);
    const airborne = high && flying(high);
    const mixed = grounded && airborne ? mixJoints(airborne, grounded, planted) : (grounded ?? airborne)!;
    const joints = withArms(mixed, (high ?? low!.shape).arms, form.holds, form.held(at));
    const body = assemble(joints);
    const { centre, inertia } = weigh(body, skis);
    return {
      joints,
      centre,
      stands: sub(centre, soles(body, skis)),
      over: twisting ? (inertia([1, 0, 0]) + inertia([0, 0, 1])) / 2 : inertia(across),
      about: inertia(UP),
    };
  };
};

const rotation = (axis: Axis, poses: readonly Pose[], flight: number): ((tick: number) => { dips: number; twist: number }) => {
  const corks = Math.max(1, axis.over);
  const dips = new Float64Array(poses.length);
  const twist = new Float64Array(poses.length);
  const step = poses.map((_, i) => {
    const now = (EARLIEST + i) * TICK;
    return (clamp(now, 0, flight) - clamp(now - TICK, 0, flight)) * ramp(now, 0, 0.09);
  });
  poses.forEach(({ over }, i) => {
    dips[i] = (dips[i - 1] ?? 0) + step[i]! / over;
  });
  const whole = dips[poses.length - 1]!;
  poses.forEach(({ over, about }, i) => {
    const cork = (dips[i]! / whole) * corks;
    const at = clamp(Math.round(cork) - 1, 0, corks - 1);
    const share = mix(axis.twists[at]!, axis.twists[Math.min(at + 1, corks - 1)]!, ramp(cork, at + 0.8, at + 1.2));
    const rate = axis.over ? Math.max(0.03, 1 / about - 1 / over) : 1 / about;
    twist[i] = (twist[i - 1] ?? 0) + step[i]! * rate * share;
  });
  const wanted = sumOf(axis.twists);
  const through = twist[poses.length - 1]! || 1;
  return (tick) => ({ dips: (dips[tick - EARLIEST]! / whole) * axis.over * 2 * Math.PI, twist: (twist[tick - EARLIEST]! / through) * wanted });
};

const perform = (trick: Trick, place: Place) => {
  const skis = place === 'snow';
  const axis = axisOf(trick);
  const form = formOf(trick, axis, skis);
  const pose = poser(axis, form, skis);
  const jump = jumpFor(degrees(trick));

  const standsAt = (time: number, air: number, since: number): Vec => pose({ time, air, since, impact: 0, carried: ORIGIN }).stands;
  const stands = { early: standsAt(-TICK, 0, -1), leaving: standsAt(0, 0, -1), landing: standsAt(9, 1, 0) };
  const course = skis ? overSnow(trick, jump, stands) : onBed(trick, stands);
  const { flight, touch, slope, impact } = course;

  const poseAt = (tick: number, carried: Vec): Pose => {
    const time = tick * TICK;
    return pose({ time, air: clamp(time / flight, 0, 1), since: time - flight, impact, carried });
  };
  const flown = Array.from({ length: touch - EARLIEST }, (_, i) => poseAt(EARLIEST + i, ORIGIN));
  const turned = rotation(axis, flown, flight);
  const facing = (tick: number): Quat => {
    const { dips, twist } = turned(tick);
    return axis.facing(dips, twist, (tick * TICK) / flight, skis ? jump.takeoff : 0, slope);
  };
  const arriving = scale(rotate(undo(facing(touch - 1)), spun(facing(touch - 2), facing(touch - 1))), RATE / RADIANS);
  const landed = Array.from({ length: RUNOUT }, (_, i) => poseAt(touch + i, arriving));

  const steps = [...flown, ...landed].map((now, i) => {
    const tick = EARLIEST + i;
    if (tick <= 0) return { ...now, ...course.before(tick, now.stands), body: now.centre };
    if (tick < touch) return { ...now, aim: facing(tick), centre: course.through(tick), body: now.centre };
    return { ...now, ...course.after(tick, now.stands), body: now.centre };
  });
  return { ...course, table: jump.table, momentum: axis.momentum, lead: form.lead, steps };
};

export const bake = (trick: Trick, place: Place): Take => {
  const { flight, touch, touchdown, table, momentum, lead, steps } = perform({ ...trick, side: 'left' }, place);
  const right = kindOf(trick.family).sided && trick.side === 'right';
  const flip = right ? -1 : 1;
  const placed = ([x, y, z]: Vec): Vec => [flip * x, y, z];
  const swung = ([x, y, z]: Vec): Vec => [x, flip * y, flip * z];
  const faced = ([x, y, z, w]: Quat): Quat => [...swung([x, y, z]), w];

  const count = steps.length;
  const aims = new Float32Array(count * 4);
  const centres = new Float32Array(count * 3);
  const crowns = new Float32Array(count * 3);
  const spins = new Float32Array(count * 3);
  const beds = new Float32Array(count);
  const bones = new Float32Array(count * SKELETON);
  const gaze = gazer(trick, flight, touchdown);
  let top = 0;

  steps.forEach(({ aim, centre, body: middle, stands, joints }, i) => {
    const tick = EARLIEST + i;
    const time = tick * TICK;
    const root = sub(centre, rotate(aim, middle));
    const looking = [...joints];
    looking[HEAD] = gaze(joints, aim, root, time, lead({ time, air: clamp(time / flight, 0, 1) }));
    const body = assemble(looking);
    for (let bone = 0; bone < BONES.length; bone++) {
      const source = right ? opposite(bone) : bone;
      bones.set([...faced(body.aim[source]!), ...placed(sub(body.at[source]!, middle))], i * SKELETON + bone * BONE);
    }
    const inFlight = tick > 0 && tick < touch;
    aims.set(faced(aim), i * 4);
    centres.set(placed(centre), i * 3);
    crowns.set(placed(rotate(aim, add(sub(body.at[HEAD]!, middle), rotate(body.aim[CHEST]!, CROWN)))), i * 3);
    if (inFlight) spins.set(swung(scale(spun(steps[i - 1]!.aim, aim), RATE)), i * 3);
    if (place === 'trampoline') beds[i] = Math.max(0, stands[1] - centre[1]);
    if (inFlight) top = Math.max(top, centre[1]);
  });

  return {
    trick,
    place,
    table,
    start: EARLIEST * TICK,
    flight,
    end: (EARLIEST + count - 1) * TICK,
    count,
    momentum: swung(momentum),
    touchdown: placed(touchdown),
    top,
    aims,
    centres,
    crowns,
    spins,
    beds,
    bones,
  };
};

const vecAt = (from: Float32Array, i: number, share: number): Vec => [
  mix(from[i * 3]!, from[i * 3 + 3]!, share),
  mix(from[i * 3 + 1]!, from[i * 3 + 4]!, share),
  mix(from[i * 3 + 2]!, from[i * 3 + 5]!, share),
];
const quatAt = (from: Float32Array, a: number, b: number, share: number): Quat =>
  mixQuat([from[a]!, from[a + 1]!, from[a + 2]!, from[a + 3]!], [from[b]!, from[b + 1]!, from[b + 2]!, from[b + 3]!], share);
const sampleAt = ({ start, count }: Take, time: number): [i: number, share: number] => {
  const place = clamp((time - start) * RATE, 0, count - 1);
  const i = Math.min(count - 2, Math.floor(place));
  return [i, place - i];
};
export const centreAt = (take: Take, time: number): Vec => vecAt(take.centres, ...sampleAt(take, time));
export const crownAt = (take: Take, time: number): Vec => vecAt(take.crowns, ...sampleAt(take, time));

export interface Bone {
  readonly aim: Quat;
  readonly at: Vec;
}
export const boneAt = (bones: Float32Array, bone: number): Bone => {
  const from = bone * BONE;
  return {
    aim: [bones[from]!, bones[from + 1]!, bones[from + 2]!, bones[from + 3]!],
    at: [bones[from + 4]!, bones[from + 5]!, bones[from + 6]!],
  };
};
export const moved = (frame: Frame, along: number): Frame => {
  const [x, y, z] = frame.centre;
  return { ...frame, centre: [x, y, z + along], bones: frame.bones.map((value, i) => (i % BONE === BONE - 1 ? value + along : value)) };
};

const HOLLOW = 0.4;
const flexAt = ({ place, table, flight }: Take, time: number, z: number): number => {
  if (place !== 'snow' || (time > 0 && time < flight)) return 0;
  const { ground } = jumpOf(table);
  const ahead = Math.min(z + HOLLOW, time > 0 ? z + HOLLOW : 0);
  const { slope } = ground(z);
  const hollow = (Math.tan(ground(ahead).slope) - Math.tan(ground(ahead - 2 * HOLLOW).slope)) / (2 * HOLLOW);
  return (hollow * (SKI.length * Math.cos(slope)) ** 2) / 2;
};

export const seek = (take: Take, time: number, into: Frame): Frame => {
  const [i, share] = sampleAt(take, time);
  into.time = clamp(time, take.start, take.end);
  into.aim = quatAt(take.aims, i * 4, i * 4 + 4, share);
  into.centre = vecAt(take.centres, i, share);
  into.speed = scale(sub(vecAt(take.centres, i, 1), vecAt(take.centres, i, 0)), RATE);
  into.spin = vecAt(take.spins, i, share);
  into.bed = mix(take.beds[i]!, take.beds[i + 1]!, share);
  into.flex = flexAt(take, into.time, into.centre[2]);
  for (let bone = 0; bone < BONES.length; bone++) {
    const a = i * SKELETON + bone * BONE;
    const b = a + SKELETON;
    const at = (k: number): number => mix(take.bones[a + k]!, take.bones[b + k]!, share);
    into.bones.set(compose(into.aim, quatAt(take.bones, a, b, share)), bone * BONE);
    into.bones.set(add(into.centre, rotate(into.aim, [at(4), at(5), at(6)])), bone * BONE + 4);
  }
  return into;
};
