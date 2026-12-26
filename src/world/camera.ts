import { ORIGIN, RADIANS, type Vec, add, clamp, distance, mix, mixVec, ramp, scale } from '../math.ts';
import type { View } from '../show/show.ts';
import type { Place, Take } from '../trick/take.ts';
import { LAWN } from './floor.ts';
import { type Matrix, looking, perspective, times } from './matrix.ts';
import { SUMMITS } from './range.ts';

export interface Sight {
  readonly eye: Vec;
  readonly from: Way;
  readonly away: number;
  readonly view: Matrix;
  readonly turn: Matrix;
}

export type Way = Pick<View, 'yaw' | 'pitch'>;

export interface Framing {
  readonly aspect: number;
  readonly aside: number;
  readonly shift: number;
  readonly lift: number;
  readonly sink: number;
}

export const NEAR = 0.1;
const FAR = 700;
export const HALF_TALL = Math.tan(16 * RADIANS);
const REACH = 1.4;
const STANDS = 1.4;
const CLOSEST = 7;
const BEFORE_LIP = 2.6;
const PAST_LANDING = 1.6;
const ON_BED = 3;
const LEFTMOST = -0.76;
const LANDS_AT = 0.72;
const FLIES_AT = 0.48;
const FEET = 0.5;
const LEAD = { share: 0.9, beyond: 2, most: 1.2 } as const;
const AGROUND = { yaw: -12, pitch: -16, sag: 0.24 } as const;
const BED = { below: -0.4, over: 1.05, give: 0.3 } as const;
const SPARE = { beyond: 1.5, share: 0.5 } as const;

export const outFrom = ({ yaw, pitch }: Way): Vec => {
  const level = Math.cos(pitch * RADIANS);
  return [-Math.cos(yaw * RADIANS) * level, Math.sin(pitch * RADIANS), Math.sin(yaw * RADIANS) * level];
};

export const see = (from: Way, target: Vec, away: number, range: Way, { aspect, aside, shift, lift, sink }: Framing, floor: (eye: Vec) => number): Sight => {
  const wished = add(target, scale(outFrom(from), away));
  const eye: Vec = [wished[0], Math.max(wished[1], floor(wished)), wished[2]];
  const lens = { height: HALF_TALL, aspect, lift, near: NEAR, far: FAR };
  const further = distance(eye, target);
  return {
    eye,
    from: { yaw: from.yaw, pitch: Math.asin((eye[1] - target[1]) / further) / RADIANS },
    away: further,
    view: times(perspective({ ...lens, shift: aside }), looking(eye, target)),
    turn: times(perspective({ ...lens, shift, lift: lift + sink }), looking(ORIGIN, scale(outFrom(range), -1))),
  };
};

export const summitAt = (place: Place, { yaw, pitch }: Way, aspect: number, height: number, clear: number): { swing: number; sink: number } => {
  const { around, up } = SUMMITS[place];
  const steep = Math.tan(up * RADIANS);
  const level = Math.cos(pitch * RADIANS) - steep * Math.sin(pitch * RADIANS);
  const off = Math.max((around + yaw) * RADIANS, Math.atan(Math.max(LEFTMOST, clear) * HALF_TALL * aspect * level));
  const rise = Math.atan(steep / Math.cos(off));
  return { swing: off / RADIANS - around - yaw, sink: Math.tan(rise + pitch * RADIANS) / HALF_TALL - height };
};

export const lowered = ({ place, table }: Take, z: number): Readonly<Record<keyof typeof AGROUND, number>> => {
  const aground = place === 'snow' ? 1 - ramp(z, -2, 3) * (1 - ramp(z, table - 1, table + 4)) : 0;
  return { yaw: AGROUND.yaw * aground, pitch: AGROUND.pitch * aground, sag: AGROUND.sag * aground };
};

export const sagOf = (away: number, free: number): number => Math.max(0, free - SPARE.beyond / (away * HALF_TALL)) * SPARE.share;

const leadFor = ({ place, table }: Take, z: number, half: number): number =>
  place === 'snow' ? clamp((half - LEAD.beyond) * LEAD.share, 0, LEAD.most) * (1 - ramp(z, 0, table * 0.4) * (1 - ramp(z, table * 0.6, table + 2))) : 0;

const overBed = (rider: number, room: number): number => {
  const [bed, held] = [BED.below + room, rider + Math.min(BED.over - room, 0)];
  return (bed + held + Math.hypot(bed - held, BED.give)) / 2;
};

export const frameUp = (take: Take, centre: Vec, { yaw, zoom }: View, aspect: number, free: number, wide: number): { target: Vec; away: number } => {
  const { touchdown, top, place } = take;
  const stands = place === 'snow' ? STANDS : (top + BED.over - BED.below) / 2;
  const near = Math.max(CLOSEST, REACH / (HALF_TALL * aspect), stands / (HALF_TALL * free));
  const [start, end, low] = place === 'snow' ? [-BEFORE_LIP, touchdown[2] + PAST_LANDING, touchdown[1]] : [-ON_BED, ON_BED, LAWN];
  const half = (end - start) / 2;
  const deep = Math.abs(Math.sin(yaw * RADIANS));
  const beside = Math.abs(Math.cos(yaw * RADIANS));
  const across = half * beside + 2 * deep;
  const tall = (top - FEET - low) / (LANDS_AT + FLIES_AT);
  const far = Math.max(across / (HALF_TALL * aspect), tall / (HALF_TALL * free)) + half * deep;
  const middle: Vec = [0, low + LANDS_AT * free * far * HALF_TALL, start + half];
  const ahead: Vec = [0, 0, leadFor(take, centre[2], (near / zoom) * HALF_TALL * aspect) * beside];
  const follows: Vec = place === 'snow' ? add(centre, ahead) : [0, overBed(centre[1], (near / zoom) * HALF_TALL * free), centre[2]];
  return { target: mixVec(follows, middle, wide), away: mix(near, far, wide) / zoom };
};
