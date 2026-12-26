import { UP, type Vec, cross, dot, sub, unit } from '../math.ts';

export type Matrix = Float32Array;
export type Pair = readonly [left: number, right: number];

export const times = (a: Matrix, b: Matrix): Matrix => {
  const out = new Float32Array(16);
  for (let column = 0; column < 4; column++)
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let i = 0; i < 4; i++) sum += a[i * 4 + row]! * b[column * 4 + i]!;
      out[column * 4 + row] = sum;
    }
  return out;
};

export interface Lens {
  readonly height: number;
  readonly aspect: number;
  readonly shift: number;
  readonly lift: number;
  readonly near: number;
  readonly far: number;
}

export const perspective = ({ height, aspect, shift, lift, near, far }: Lens): Matrix => {
  const tall = 1 / height;
  return new Float32Array([tall / aspect, 0, 0, 0, 0, tall, 0, 0, shift, lift, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]);
};

export const looking = (from: Vec, to: Vec): Matrix => {
  const back = unit(sub(from, to));
  const right = unit(cross(UP, back));
  const over = cross(back, right);
  return new Float32Array([
    right[0], over[0], back[0], 0,
    right[1], over[1], back[1], 0,
    right[2], over[2], back[2], 0,
    -dot(right, from), -dot(over, from), -dot(back, from), 1,
  ]);
};

export const parallel = (halfWidth: number, near: number, far: number): Matrix =>
  new Float32Array([1 / halfWidth, 0, 0, 0, 0, 1 / halfWidth, 0, 0, 0, 0, 2 / (near - far), 0, 0, 0, (far + near) / (near - far), 1]);

export interface Box {
  readonly low: Vec;
  readonly high: Vec;
}

export const touches = (view: Matrix, { low, high }: Box, [left, right]: Pair): boolean => {
  const most = (across: number, deep: number): number => {
    const along = (i: number): number => across * view[i * 4]! + deep * view[i * 4 + 3]!;
    return [0, 1, 2].reduce((sum, i) => sum + Math.max(along(i) * low[i]!, along(i) * high[i]!), along(3));
  };
  return most(0, 1) > 0 && most(1, -left) > 0 && most(-1, right) > 0;
};

export const project = (matrix: Matrix, [x, y, z]: Vec): Vec => {
  const w = matrix[3]! * x + matrix[7]! * y + matrix[11]! * z + matrix[15]!;
  const row = (i: number): number => (matrix[i]! * x + matrix[i + 4]! * y + matrix[i + 8]! * z + matrix[i + 12]!) / w;
  return [row(0), row(1), w];
};
