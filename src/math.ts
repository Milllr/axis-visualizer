export type Vec = readonly [x: number, y: number, z: number];
export type Quat = readonly [x: number, y: number, z: number, w: number];

export const RADIANS = Math.PI / 180;
export const UP: Vec = [0, 1, 0];
export const LEFT: Vec = [1, 0, 0];
export const FORWARD: Vec = [0, 0, 1];
export const ORIGIN: Vec = [0, 0, 0];
export const STILL: Quat = [0, 0, 0, 1];

export const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));
export const wrapped = (degrees: number): number => ((((degrees + 180) % 360) + 360) % 360) - 180;
export const mix = (from: number, to: number, share: number): number => from + (to - from) * share;
const ease = (share: number): number => {
  const x = clamp(share, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
};
export const ramp = (value: number, from: number, to: number): number => ease((value - from) / (to - from));

export const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec, by: number): Vec => [a[0] * by, a[1] * by, a[2] * by];
export const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const length = (a: Vec): number => Math.sqrt(dot(a, a));
export const distance = (a: Vec, b: Vec): number => length(sub(a, b));
export const mixVec = (a: Vec, b: Vec, share: number): Vec => [
  mix(a[0], b[0], share),
  mix(a[1], b[1], share),
  mix(a[2], b[2], share),
];
export const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (a: Vec, otherwise: Vec = UP): Vec => {
  const size = length(a);
  return size < 1e-9 ? otherwise : scale(a, 1 / size);
};

export const turn = (axis: Vec, angle: number): Quat => {
  const sine = Math.sin(angle / 2);
  return [axis[0] * sine, axis[1] * sine, axis[2] * sine, Math.cos(angle / 2)];
};
export const compose = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const undo = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];
export const rotate = (q: Quat, v: Vec): Vec => {
  const x = 2 * (q[1] * v[2] - q[2] * v[1]);
  const y = 2 * (q[2] * v[0] - q[0] * v[2]);
  const z = 2 * (q[0] * v[1] - q[1] * v[0]);
  return [
    v[0] + q[3] * x + q[1] * z - q[2] * y,
    v[1] + q[3] * y + q[2] * x - q[0] * z,
    v[2] + q[3] * z + q[0] * y - q[1] * x,
  ];
};
export const mixQuat = (a: Quat, b: Quat, share: number): Quat => {
  const near = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const angle = Math.acos(Math.min(1, Math.abs(near)));
  const sine = Math.sin(angle);
  const from = sine < 1e-5 ? 1 - share : Math.sin((1 - share) * angle) / sine;
  const to = (sine < 1e-5 ? share : Math.sin(share * angle) / sine) * Math.sign(near || 1);
  return [a[0] * from + b[0] * to, a[1] * from + b[1] * to, a[2] * from + b[2] * to, a[3] * from + b[3] * to];
};
const between = (from: Vec, to: Vec): Quat => {
  const axis = cross(from, to);
  const size = length(axis);
  if (size < 1e-9) return dot(from, to) > 0 ? STILL : turn(LEFT, Math.PI);
  return turn(scale(axis, 1 / size), Math.atan2(size, dot(from, to)));
};
export const facing = (up: Vec, forward: Vec): Quat => {
  const upright = between(UP, unit(up));
  const ahead = rotate(upright, FORWARD);
  const flat = unit(sub(forward, scale(up, dot(forward, up))), ahead);
  return compose(turn(unit(up), Math.atan2(dot(cross(ahead, flat), unit(up)), dot(ahead, flat))), upright);
};
export const spun = (from: Quat, to: Quat): Vec => {
  const step = compose(to, undo(from));
  const sign = step[3] < 0 ? -1 : 1;
  const sine = length([step[0], step[1], step[2]]);
  if (sine < 1e-9) return ORIGIN;
  const angle = 2 * Math.atan2(sine, step[3] * sign);
  return scale([step[0], step[1], step[2]], (sign * angle) / sine);
};
