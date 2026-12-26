import { type Vec, add, compose, rotate, scale, sub, undo } from '../math.ts';
import { BONES } from '../trick/body.ts';
import { type Bone, type Frame, SKELETON, boneAt } from '../trick/take.ts';
import type { Mesh, Painter } from './gl.ts';

const STRIDE = 24;
const PLANES = [
  [Int16Array, 3, 0],
  [Int8Array, 3, 6],
  [Uint8Array, 1, 9],
  [Uint8Array, 1, 10],
  [Uint8Array, 4, 11],
  [Uint8Array, 4, 15],
  [Uint16Array, 2, 20],
] as const;
const COUNTS = 3;

export const POSE = { BONES: BONES.length, EACH: BONES.length * 2 + 3, MOST: 16 } as const;
const FLOATS = POSE.EACH * 4;
export const POSES_FLOATS = FLOATS * POSE.MOST;

export interface Skier {
  readonly full: Mesh;
  readonly light: Mesh;
  readonly rest: readonly Bone[];
}

export const skierFrom = ({ gl, upload, mesh }: Painter, packed: ArrayBuffer): Skier => {
  const [count = 0, full = 0, light = 0] = new Uint32Array(packed, 0, COUNTS);
  const bones = new Float32Array(packed, COUNTS * 4, SKELETON);
  const vertices = new ArrayBuffer(count * STRIDE);
  let from = COUNTS * 4 + bones.byteLength;
  for (const [Kind, planes, offset] of PLANES) {
    const size = Kind.BYTES_PER_ELEMENT;
    for (let plane = 0; plane < planes; plane++) {
      const deltas = new Kind(packed.slice(from, from + count * size));
      const out = new Kind(vertices, 0, Math.floor(vertices.byteLength / size));
      let value = 0;
      for (let i = 0; i < count; i++) {
        value += deltas[i]!;
        out[(i * STRIDE + offset) / size + plane] = value;
      }
      from += count * size;
    }
  }
  const indices = new Uint16Array(packed.slice(from, from + (full + light) * 2));
  for (let i = 1; i < indices.length; i++) indices[i]! += indices[i - 1]!;
  const points = upload(vertices);
  const attributes = [
    { place: 0, size: 3, type: gl.SHORT, offset: 0 },
    { place: 1, size: 3, type: gl.BYTE, offset: 6, normalized: true },
    { place: 2, size: 2, type: gl.UNSIGNED_BYTE, offset: 9 },
    { place: 3, size: 4, type: gl.UNSIGNED_BYTE, offset: 11, whole: true },
    { place: 4, size: 4, type: gl.UNSIGNED_BYTE, offset: 15, normalized: true },
    { place: 5, size: 2, type: gl.UNSIGNED_SHORT, offset: 20, normalized: true },
  ];
  return {
    full: mesh(points, STRIDE, attributes, indices.subarray(0, full)),
    light: mesh(points, STRIDE, attributes, indices.subarray(full)),
    rest: BONES.map((_, bone) => boneAt(bones, bone)),
  };
};

export const writePose = (out: Float32Array, slot: number, rest: readonly Bone[], { bones, centre, spin, speed, time, flex }: Frame): void => {
  const start = slot * FLOATS;
  rest.forEach((before, bone) => {
    const now = boneAt(bones, bone);
    const real = compose(now.aim, undo(before.aim));
    const [x, y, z] = scale(sub(now.at, rotate(real, before.at)), 0.5);
    out.set(real, start + bone * 8);
    out.set(compose([x, y, z, 0], real), start + bone * 8 + 4);
  });
  out.set([...centre, time, ...spin, flex, ...speed, 0], start + BONES.length * 8);
};

export const middleOf = (frames: readonly Frame[]): Vec =>
  scale(frames.reduce<Vec>((sum, { centre }) => add(sum, centre), [0, 0, 0]), 1 / frames.length);
